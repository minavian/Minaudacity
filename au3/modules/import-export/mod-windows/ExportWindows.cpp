// Owner: Mina Vian. GPL-3.0, like the rest

#include "ExportWindows.h"

#include <algorithm>
#include <cwchar>
#include <memory>
#include <string>
#include <vector>

#include "au3-import-export/ExportPluginHelpers.h"
#include "au3-import-export/PlainExportOptionsEditor.h"
#include "au3-mixer/Mix.h"
#include "au3-tags/Tags.h"

#define NOMINMAX
#include <windows.h>
#include <initguid.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <propkey.h>
#include <propsys.h>
#include <shobjidl.h>
#include <wrl/client.h>

using Microsoft::WRL::ComPtr;

namespace {
constexpr int BIT_RATE = 0;
constexpr int BEST = 192;
constexpr size_t RUN = 8192;

TranslatableString kbps(int n) { return TranslatableString("import-export", "%1 kbps").arg(n); }

// the only four and the only two rates the encoder knows
const std::initializer_list<PlainExportOptionsEditor::OptionDesc> OPTIONS {
    {
        {
            BIT_RATE, TranslatableString("import-export", "Bit Rate"),
            BEST,
            ExportOption::TypeEnum,
            { 96, 128, 160, BEST },
            { kbps(96), kbps(128), kbps(160), kbps(BEST) }
        }, wxT("/FileFormats/M4ABitRate")
    }
};
const ExportOptionsEditor::SampleRateList RATES { 44100, 48000 };

// looked up when the first file needs it, the start stays fast
struct Media {
    decltype(&MFStartup) start = nullptr;
    decltype(&MFShutdown) stop = nullptr;
    decltype(&MFCreateMediaType) type = nullptr;
    decltype(&MFCreateAttributes) attributes = nullptr;
    decltype(&MFCreateFile) file = nullptr;
    decltype(&MFCreateSample) sample = nullptr;
    decltype(&MFCreateMemoryBuffer) buffer = nullptr;
    decltype(&MFCreateSinkWriterFromURL) writer = nullptr;
    decltype(&PSCoerceToCanonicalValue) fit = nullptr;

    static const Media* get()
    {
        static const Media all = [] {
            Media m;
            const HMODULE plat = LoadLibraryExW(L"mfplat.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
            const HMODULE write = LoadLibraryExW(L"mfreadwrite.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
            const HMODULE props = LoadLibraryExW(L"propsys.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
            const auto find = [](HMODULE from, const char* name, auto& to) {
                to = from ? reinterpret_cast<std::remove_reference_t<decltype(to)> >(GetProcAddress(from, name)) : nullptr;
            };
            find(plat, "MFStartup", m.start);
            find(plat, "MFShutdown", m.stop);
            find(plat, "MFCreateMediaType", m.type);
            find(plat, "MFCreateAttributes", m.attributes);
            find(plat, "MFCreateFile", m.file);
            find(plat, "MFCreateSample", m.sample);
            find(plat, "MFCreateMemoryBuffer", m.buffer);
            find(write, "MFCreateSinkWriterFromURL", m.writer);
            find(props, "PSCoerceToCanonicalValue", m.fit);
            return m;
        }();
        return all.start && all.stop && all.type && all.attributes && all.file && all.sample && all.buffer && all.writer ? &all : nullptr;
    }
};

// everything windows gave out has to be back before it is stopped
struct Session {
    const Media* const media = Media::get();
    const bool com = SUCCEEDED(CoInitializeEx(nullptr, COINIT_MULTITHREADED));
    const bool on = media && SUCCEEDED(media->start(MF_VERSION, MFSTARTUP_LITE));

    ~Session()
    {
        if (on) {
            media->stop();
        }
        if (com) {
            CoUninitialize();
        }
    }
};

class WindowsExportProcessor final : public ExportProcessor
{
public:
    bool Initialize(AudacityProject& project, const Parameters& parameters, const wxFileNameWrapper& filename,
                    double t0, double t1, bool selectedOnly, double rate, unsigned channels,
                    MixerOptions::Downmix* mixerSpec, const Tags* tags) override
    {
        m_path = filename.GetFullPath().ToStdWstring();
        m_t0 = t0;
        m_t1 = t1;
        m_rate = rate > RATES.front() ? RATES.back() : RATES.front();
        m_channels = std::clamp(channels, 1u, 2u);
        m_kbps = ExportPluginHelpers::GetParameterValue(parameters, BIT_RATE, BEST);
        m_mixer = ExportPluginHelpers::CreateMixer(project, selectedOnly, t0, t1, m_channels, RUN, true, m_rate, int16Sample, mixerSpec);
        m_status = selectedOnly
                   ? TranslatableString("import-export", "Exporting selected audio at %1 kbps").Format(m_kbps)
                   : TranslatableString("import-export", "Exporting the audio at %1 kbps").Format(m_kbps);

        const Tags& from = tags ? *tags : Tags::Get(project);
        for (const auto& [name, key] : { std::pair { TAG_TITLE, PKEY_Title }, { TAG_ARTIST, PKEY_Music_Artist },
                                         { TAG_ALBUM, PKEY_Music_AlbumTitle }, { TAG_TRACK, PKEY_Music_TrackNumber },
                                         { TAG_YEAR, PKEY_Media_Year }, { TAG_GENRE, PKEY_Music_Genre }, { TAG_COMMENTS, PKEY_Comment } }) {
            if (const wxString value = from.GetTag(name); !value.empty()) {
                m_tags.emplace_back(key, value.ToStdWstring());
            }
        }
        return true;
    }

    ExportResult Process(ExportProcessorDelegate& delegate) override
    {
        delegate.SetStatusString(m_status);

        const Session session;
        if (!session.on) {
            throw ExportException(TranslatableString("import-export", "Windows has no AAC encoder on this computer").Translation());
        }
        const Media& media = *session.media;

        const ExportResult result = write(media, delegate);
        if (result == ExportResult::Success || result == ExportResult::Stopped) {
            tag(media);
        }
        return result;
    }

private:
    ExportResult write(const Media& media, ExportProcessorDelegate& delegate)
    {
        ComPtr<IMFByteStream> file;
        if (FAILED(media.file(MF_ACCESSMODE_READWRITE, MF_OPENMODE_DELETE_IF_EXIST, MF_FILEFLAGS_NONE, m_path.c_str(), &file))) {
            throw ExportException(TranslatableString("import-export", "Unable to open target file for writing").Translation());
        }

        DWORD stream = 0;
        const ComPtr<IMFSinkWriter> writer = begin(media, file.Get(), stream);
        if (!writer) {
            throw ExportException(TranslatableString("import-export", "Windows couldn’t start its AAC encoder").Translation());
        }

        const UINT32 each = m_channels * sizeof(short);
        LONGLONG done = 0;
        auto result = ExportResult::Success;
        while (result == ExportResult::Success) {
            const size_t count = m_mixer->Process();
            if (count == 0) {
                break;
            }

            // from the count and not added up, else it would drift
            const auto at = [&](LONGLONG frames) { return frames * 10'000'000 / m_rate; };
            const DWORD size = DWORD(count * each);
            ComPtr<IMFMediaBuffer> buffer;
            ComPtr<IMFSample> sample;
            BYTE* to = nullptr;
            if (FAILED(media.buffer(size, &buffer)) || FAILED(buffer->Lock(&to, nullptr, nullptr))) {
                throw full();
            }
            memcpy(to, m_mixer->GetBuffer(), size);
            buffer->Unlock();
            buffer->SetCurrentLength(size);
            if (FAILED(media.sample(&sample)) || FAILED(sample->AddBuffer(buffer.Get()))
                || FAILED(sample->SetSampleTime(at(done))) || FAILED(sample->SetSampleDuration(at(done + LONGLONG(count)) - at(done)))
                || FAILED(writer->WriteSample(stream, sample.Get()))) {
                throw full();
            }
            done += LONGLONG(count);
            result = ExportPluginHelpers::UpdateProgress(delegate, *m_mixer, m_t0, m_t1);
        }

        if (result != ExportResult::Cancelled && result != ExportResult::Error && FAILED(writer->Finalize())) {
            throw full();
        }
        return result;
    }

    ComPtr<IMFSinkWriter> begin(const Media& media, IMFByteStream* file, DWORD& stream) const
    {
        const auto kind = [&](const GUID& what, ComPtr<IMFMediaType>& type) {
            return SUCCEEDED(media.type(&type))
                   && SUCCEEDED(type->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Audio))
                   && SUCCEEDED(type->SetGUID(MF_MT_SUBTYPE, what))
                   && SUCCEEDED(type->SetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE, 16))
                   && SUCCEEDED(type->SetUINT32(MF_MT_AUDIO_SAMPLES_PER_SECOND, UINT32(m_rate)))
                   && SUCCEEDED(type->SetUINT32(MF_MT_AUDIO_NUM_CHANNELS, m_channels));
        };

        ComPtr<IMFAttributes> how;
        ComPtr<IMFSinkWriter> writer;
        ComPtr<IMFMediaType> aac, pcm;
        const UINT32 each = m_channels * sizeof(short);
        const bool ok = kind(MFAudioFormat_AAC, aac)
                        && SUCCEEDED(aac->SetUINT32(MF_MT_AUDIO_AVG_BYTES_PER_SECOND, UINT32(m_kbps) * 1000 / 8))
                        && kind(MFAudioFormat_PCM, pcm)
                        && SUCCEEDED(pcm->SetUINT32(MF_MT_AUDIO_BLOCK_ALIGNMENT, each))
                        && SUCCEEDED(pcm->SetUINT32(MF_MT_AUDIO_AVG_BYTES_PER_SECOND, each * UINT32(m_rate)))
                        && SUCCEEDED(media.attributes(&how, 1))
                        && SUCCEEDED(how->SetGUID(MF_TRANSCODE_CONTAINERTYPE, MFTranscodeContainerType_MPEG4))
                        && SUCCEEDED(media.writer(nullptr, file, how.Get(), &writer))
                        && SUCCEEDED(writer->AddStream(aac.Get(), &stream))
                        && SUCCEEDED(writer->SetInputMediaType(stream, pcm.Get(), nullptr))
                        && SUCCEEDED(writer->BeginWriting());
        return ok ? writer : nullptr;
    }

    // the sound is safe in the file already, song details that don't fit are no reason to fail
    void tag(const Media& media) const
    {
        ComPtr<IPropertyStore> store;
        if (m_tags.empty() || !media.fit
            || FAILED(SHGetPropertyStoreFromParsingName(m_path.c_str(), nullptr, GPS_READWRITE, IID_PPV_ARGS(&store)))) {
            return;
        }
        for (const auto& [key, text] : m_tags) {
            PROPVARIANT value;
            value.vt = VT_LPWSTR;
            const size_t size = (text.size() + 1) * sizeof(wchar_t);
            value.pwszVal = static_cast<wchar_t*>(CoTaskMemAlloc(size));
            if (value.pwszVal) {
                memcpy(value.pwszVal, text.c_str(), size);
                if (SUCCEEDED(media.fit(key, &value))) {
                    store->SetValue(key, value);
                }
            }
            PropVariantClear(&value);
        }
        store->Commit();
    }

    static ExportException full()
    {
        return ExportException(TranslatableString("import-export", "The file couldn’t be written, the disk may be full").Translation());
    }

    std::wstring m_path;
    double m_t0 = 0;
    double m_t1 = 0;
    int m_rate = 0;
    unsigned m_channels = 0;
    int m_kbps = 0;
    std::unique_ptr<Mixer> m_mixer;
    TranslatableString m_status;
    std::vector<std::pair<PROPERTYKEY, std::wstring> > m_tags;
};
}

bool ExportWindows::Available()
{
    // only a look at the disk, this runs at every start
    wchar_t folder[MAX_PATH];
    const UINT size = GetSystemDirectoryW(folder, MAX_PATH);
    return size && size < MAX_PATH
           && GetFileAttributesW((std::wstring(folder) + L"\\mfaacenc.dll").c_str()) != INVALID_FILE_ATTRIBUTES;
}

int ExportWindows::GetFormatCount() const
{
    return 1;
}

FormatInfo ExportWindows::GetFormatInfo(int) const
{
    return { wxT("M4A"), TranslatableString("import-export", "M4A (AAC) Files"), { wxT("m4a") }, 2, true };
}

std::unique_ptr<ExportOptionsEditor> ExportWindows::CreateOptionsEditor(int, ExportOptionsEditor::Listener* listener) const
{
    return std::make_unique<PlainExportOptionsEditor>(OPTIONS, RATES, listener);
}

std::unique_ptr<ExportProcessor> ExportWindows::CreateProcessor(int) const
{
    return std::make_unique<WindowsExportProcessor>();
}
