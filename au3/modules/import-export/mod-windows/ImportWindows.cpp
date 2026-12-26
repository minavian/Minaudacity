// Owner: Mina Vian. GPL-3.0, like the rest

#include "ImportWindows.h"

#include <algorithm>
#include <optional>
#include <vector>

#include <wx/log.h>

#include "au3-import-export/ImportProgressListener.h"
#include "au3-import-export/ImportUtils.h"
#include "au3-tags/Tags.h"
#include "au3-wave-track/WaveTrack.h"

#define NOMINMAX
#include <windows.h>
#include <initguid.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mferror.h>
#include <mfreadwrite.h>
#include <wrl/client.h>

using Microsoft::WRL::ComPtr;

namespace {
constexpr DWORD SOUND = MF_SOURCE_READER_FIRST_AUDIO_STREAM;

const auto exts = {
    wxT("m4a"), wxT("m4r"), wxT("m4b"), wxT("aac"), wxT("adts"), wxT("3ga"), wxT("3gp"), wxT("3gpp"), wxT("3g2"), wxT("amr"),
    wxT("mp4"), wxT("m4v"), wxT("mov"), wxT("wma"), wxT("asf"), wxT("wmv"), wxT("avi"), wxT("mkv"), wxT("mka"), wxT("webm")
};

// looked up when the first file needs it, the start stays fast and a windows n w/o media parts still opens the app
struct Media {
    decltype(&MFStartup) start = nullptr;
    decltype(&MFShutdown) stop = nullptr;
    decltype(&MFCreateMediaType) type = nullptr;
    decltype(&MFCreateSourceReaderFromURL) reader = nullptr;

    static const Media* get()
    {
        static const Media all = [] {
            Media m;
            const HMODULE plat = LoadLibraryExW(L"mfplat.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
            const HMODULE read = LoadLibraryExW(L"mfreadwrite.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
            if (plat && read) {
                m.start = reinterpret_cast<decltype(m.start)>(GetProcAddress(plat, "MFStartup"));
                m.stop = reinterpret_cast<decltype(m.stop)>(GetProcAddress(plat, "MFShutdown"));
                m.type = reinterpret_cast<decltype(m.type)>(GetProcAddress(plat, "MFCreateMediaType"));
                m.reader = reinterpret_cast<decltype(m.reader)>(GetProcAddress(read, "MFCreateSourceReaderFromURL"));
            }
            return m;
        }();
        return all.start && all.stop && all.type && all.reader ? &all : nullptr;
    }
};

class WindowsImportFileHandle final : public ImportFileHandleEx
{
public:
    explicit WindowsImportFileHandle(const FilePath& filename)
        : ImportFileHandleEx(filename) {}

    ~WindowsImportFileHandle() override
    {
        m_reader.Reset();
        if (m_media) {
            m_media->stop();
        }
        if (m_com) {
            CoUninitialize();
        }
    }

    bool Open()
    {
        const Media* media = Media::get();
        if (!media) {
            return false;
        }

        m_com = SUCCEEDED(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED));
        if (FAILED(media->start(MF_VERSION, MFSTARTUP_LITE))) {
            return false;
        }
        m_media = media;

        if (FAILED(media->reader(GetFilename().wc_str(), nullptr, &m_reader))) {
            return false;
        }

        // a video has more in it, only its sound gets decoded
        m_reader->SetStreamSelection(DWORD(MF_SOURCE_READER_ALL_STREAMS), FALSE);
        if (FAILED(m_reader->SetStreamSelection(SOUND, TRUE)) || !ask()) {
            return false;
        }

        PROPVARIANT length;
        PropVariantInit(&length);
        if (SUCCEEDED(m_reader->GetPresentationAttribute(DWORD(MF_SOURCE_READER_MEDIASOURCE), MF_PD_DURATION, &length)) && length.vt == VT_UI8) {
            m_duration = double(length.uhVal.QuadPart) / 1e7;
        }
        PropVariantClear(&length);

        return true;
    }

    TranslatableString GetFileDescription() override
    {
        //: Shown in “Importing %1”, for a phone recording or the sound of a video
        return TranslatableString("import-export", "sound");
    }

    double GetDuration() const override { return m_duration; }
    int GetRequiredTrackCount() const override { return ImportUtils::RequiredTrackCountFromChannels(int(m_channels)); }
    ByteCount GetFileUncompressedBytes() override { return 0; }

    wxInt32 GetStreamCount() override { return 1; }
    const TranslatableStrings& GetStreamInfo() override
    {
        static const TranslatableStrings empty;
        return empty;
    }

    void SetStreamUsage(wxInt32, bool) override {}

    void Import(ImportProgressListener& listener, WaveTrackFactory* factory, TrackHolders& outTracks, Tags*,
                std::optional<LibFileFormats::AcidizerTags>&) override
    {
        using Result = ImportProgressListener::ImportResult;
        BeginImport();
        outTracks.clear();

        TrackListHolder tracks;
        bool whole = true;

        while (!IsCancelled() && !IsStopped()) {
            DWORD flags = 0;
            LONGLONG at = 0;
            ComPtr<IMFSample> sample;
            const HRESULT ok = m_reader->ReadSample(SOUND, 0, nullptr, &flags, &at, &sample);
            if (FAILED(ok) || (flags & MF_SOURCE_READERF_ERROR)) {
                whole = false;
                break;
            }

            // the real rate is only known now for some aac
            if (flags & MF_SOURCE_READERF_CURRENTMEDIATYPECHANGED) {
                const UINT32 rate = m_rate, channels = m_channels;
                if (!format() || (tracks && (m_rate != rate || m_channels != channels))) {
                    whole = false;
                    break;
                }
            }

            if (sample) {
                if (!tracks) {
                    tracks = factory->CreateMany(m_channels, ImportUtils::ChooseFormat(m_float ? floatSample : int16Sample), m_rate);
                }
                append(*tracks, *sample.Get());
                if (m_duration > 0) {
                    listener.OnImportProgress(std::min(1.0, double(at) / 1e7 / m_duration));
                }
            }

            if (flags & MF_SOURCE_READERF_ENDOFSTREAM) {
                break;
            }
        }

        // lets go of the file
        m_reader.Reset();

        if (IsCancelled()) {
            listener.OnImportResult(Result::Cancelled);
            return;
        }

        if (!tracks) {
            listener.OnImportResult(Result::Error);
            return;
        }

        // cut off in the middle, what's there is worth more than nothing
        if (!whole) {
            wxLogError("Windows could not read all of %s", GetFilename());
        }

        ImportUtils::FinalizeImport(outTracks, std::move(*tracks));
        listener.OnImportResult(IsStopped() ? Result::Stopped : Result::Success);
    }

private:
    // not every decoder gives floats
    bool ask()
    {
        for (const bool wantsFloat : { true, false }) {
            ComPtr<IMFMediaType> type;
            if (SUCCEEDED(m_media->type(&type))
                && SUCCEEDED(type->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Audio))
                && SUCCEEDED(type->SetGUID(MF_MT_SUBTYPE, wantsFloat ? MFAudioFormat_Float : MFAudioFormat_PCM))
                && SUCCEEDED(type->SetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE, wantsFloat ? 32 : 16))
                && SUCCEEDED(m_reader->SetCurrentMediaType(SOUND, nullptr, type.Get()))
                && format()) {
                return true;
            }
        }
        return false;
    }

    bool format()
    {
        ComPtr<IMFMediaType> type;
        GUID kind {};
        UINT32 bits = 0;
        if (FAILED(m_reader->GetCurrentMediaType(SOUND, &type))
            || FAILED(type->GetGUID(MF_MT_SUBTYPE, &kind))
            || FAILED(type->GetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE, &bits))
            || FAILED(type->GetUINT32(MF_MT_AUDIO_NUM_CHANNELS, &m_channels))
            || FAILED(type->GetUINT32(MF_MT_AUDIO_SAMPLES_PER_SECOND, &m_rate))) {
            return false;
        }
        m_float = kind == MFAudioFormat_Float;
        return m_channels > 0 && m_rate > 0 && bits == (m_float ? 32u : 16u);
    }

    void append(TrackList& tracks, IMFSample& sample)
    {
        ComPtr<IMFMediaBuffer> buffer;
        BYTE* data = nullptr;
        DWORD size = 0;
        if (FAILED(sample.ConvertToContiguousBuffer(&buffer)) || FAILED(buffer->Lock(&data, nullptr, &size))) {
            return;
        }

        const sampleFormat kind = m_float ? floatSample : int16Sample;
        const size_t each = SAMPLE_SIZE(kind), count = size / each / m_channels;
        size_t channel = 0;
        ImportUtils::ForEachChannel(tracks, [&](auto& to) {
            to.AppendBuffer(reinterpret_cast<constSamplePtr>(data) + each * channel++, kind, count, m_channels, kind);
        });
        buffer->Unlock();
    }

    const Media* m_media = nullptr;
    bool m_com = false;
    ComPtr<IMFSourceReader> m_reader;
    UINT32 m_channels = 0;
    UINT32 m_rate = 0;
    bool m_float = true;
    double m_duration = 0;
};
}

WindowsImportPlugin::WindowsImportPlugin()
    : ImportPlugin(FileExtensions(exts.begin(), exts.end()))
{
}

wxString WindowsImportPlugin::GetPluginStringID()
{
    return wxT("windows");
}

TranslatableString WindowsImportPlugin::GetPluginFormatDescription()
{
    return TranslatableString("import-export", "Phone recordings and videos");
}

std::unique_ptr<ImportFileHandle> WindowsImportPlugin::Open(const FilePath& filename, AudacityProject*)
{
    auto handle = std::make_unique<WindowsImportFileHandle>(filename);
    if (!handle->Open()) {
        return nullptr;
    }
    return handle;
}
