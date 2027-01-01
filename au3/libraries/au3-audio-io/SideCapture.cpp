/*
 * Minaudacity
 * Owner: Mina Vian
 */
#include "SideCapture.h"

#include <algorithm>
#include <cmath>
#include <string>

#ifdef _WIN32
#define NOMINMAX
#include <windows.h>
#include <audioclient.h>
#include <audioclientactivationparams.h>
#include <avrt.h>
#include <mmdeviceapi.h>
#include <mmreg.h>
#include <wrl/client.h>
#include <wrl/implements.h>
#endif

namespace {
constexpr size_t TAPS = 32;
constexpr size_t STEPS = 256;
constexpr double PI = 3.14159265358979323846;
// what is kept waiting, less and it runs dry now and then
constexpr double LEAST = 0.03;
constexpr double LEAST_OTHERS = 0.12;
// how old a packet is when it comes in, measured
constexpr double AGE = 0.01;
constexpr double AGE_OTHERS = 0.051;

size_t ringSize(double rate)
{
    size_t size = 1024;
    while (size < rate * 2) {
        size *= 2;
    }
    return size;
}
}

SideCapture::SideCapture(double rate, const std::string& microphone, bool othersOnly)
    : m_rate(rate), m_microphone(microphone), m_othersOnly(othersOnly && microphone.empty()), m_size(ringSize(rate))
{
    m_ring.resize(m_size * CHANNELS);

    // a short sinc for every place between two samples
    m_taps.resize((STEPS + 1) * TAPS);
    for (size_t s = 0; s <= STEPS; ++s) {
        double sum = 0;
        float* taps = &m_taps[s * TAPS];
        for (size_t i = 0; i < TAPS; ++i) {
            const double x = double(i) - (TAPS / 2 - 1) - double(s) / STEPS;
            const double w = x / (TAPS / 2);
            const double window = std::abs(w) >= 1 ? 0 : 0.42 + 0.5 * std::cos(PI * w) + 0.08 * std::cos(2 * PI * w);
            const double v = (std::abs(x) < 1e-9 ? 1 : std::sin(PI * x) / (PI * x)) * window;
            taps[i] = float(v);
            sum += v;
        }
        for (size_t i = 0; i < TAPS; ++i) {
            taps[i] = float(taps[i] / sum);
        }
    }
    setDelay(0);
}

SideCapture::~SideCapture()
{
    stop();
}

void SideCapture::start()
{
#ifdef _WIN32
    if (!m_thread.joinable()) {
        m_stop = false;
        m_thread = std::thread([this]() { run(); });
    }
#endif
}

void SideCapture::stop()
{
    m_stop = true;
    if (m_thread.joinable()) {
        m_thread.join();
    }
}

void SideCapture::setDelay(double seconds)
{
    const double age = m_othersOnly ? AGE_OTHERS : AGE;
    const double target = std::clamp(seconds - age, m_othersOnly ? LEAST_OTHERS : LEAST, 1.0);
    m_target = target * m_rate;
    m_early = size_t(std::max(0.0, target + age - seconds) * m_rate);
}

size_t SideCapture::early(size_t frames)
{
    const size_t now = std::min(frames, m_early);
    m_early -= now;
    return now;
}

void SideCapture::push(const float* interleaved, size_t frames)
{
    const size_t written = m_written.load(std::memory_order_relaxed);
    const size_t room = m_size - (written - m_read.load(std::memory_order_acquire));
    frames = std::min(frames, room);
    for (size_t i = 0; i < frames; ++i) {
        const size_t at = ((written + i) & (m_size - 1)) * CHANNELS;
        for (size_t c = 0; c < CHANNELS; ++c) {
            m_ring[at + c] = interleaved ? interleaved[i * CHANNELS + c] : 0.f;
        }
    }
    m_written.store(written + frames, std::memory_order_release);
}

void SideCapture::pull(float* left, float* right, size_t frames)
{
    const double target = m_target;
    size_t read = m_read.load(std::memory_order_relaxed);
    const size_t written = m_written.load(std::memory_order_acquire);
    size_t have = written - read;

    if (!m_runs && have >= size_t(target) + frames + TAPS) {
        m_runs = true;
        read = written - size_t(target) - frames - TAPS;
        have = written - read;
        m_phase = 0;
        m_step = 1;
        m_fill = target;
    }

    for (size_t n = 0; n < frames; ++n) {
        if (m_runs && have < TAPS + 1) {
            // ran dry, it starts over w/ the full delay
            m_runs = false;
        }
        float out[CHANNELS] = {};
        if (m_runs) {
            const double place = m_phase * STEPS;
            const size_t s = size_t(place);
            const float mix = float(place - s);
            const float* a = &m_taps[s * TAPS];
            const float* b = a + TAPS;
            for (size_t i = 0; i < TAPS; ++i) {
                const float tap = a[i] + (b[i] - a[i]) * mix;
                const size_t at = ((read + i) & (m_size - 1)) * CHANNELS;
                out[0] += m_ring[at] * tap;
                out[1] += m_ring[at + 1] * tap;
            }
            m_phase += m_step;
            while (m_phase >= 1) {
                m_phase -= 1;
                ++read;
                --have;
            }
        }
        if (left) {
            left[n] = out[0];
        }
        if (right) {
            right[n] = out[1];
        }
    }

    if (m_runs) {
        // two devices never run at the very same speed, a hair faster or slower keeps the distance
        const double fill = double(have) - TAPS;
        const double over = fill - target;
        if (over > m_rate * 0.15) {
            read += size_t(over);
            m_fill = target;
        } else {
            m_fill += (fill - m_fill) * std::min(1.0, frames / (m_rate * 2));
        }
        m_step = 1 + std::clamp((m_fill - target) / m_rate * 0.1, -0.002, 0.002);
    }
    m_read.store(read, std::memory_order_release);
}

#ifdef _WIN32

using Microsoft::WRL::ComPtr;

namespace {
class Activated : public Microsoft::WRL::RuntimeClass<Microsoft::WRL::RuntimeClassFlags<Microsoft::WRL::ClassicCom>,
                                                      Microsoft::WRL::FtmBase, IActivateAudioInterfaceCompletionHandler>
{
public:
    Activated()
        : m_done(CreateEventW(nullptr, TRUE, FALSE, nullptr)) {}
    ~Activated() override { CloseHandle(m_done); }

    STDMETHOD(ActivateCompleted)(IActivateAudioInterfaceAsyncOperation*) override
    {
        SetEvent(m_done);
        return S_OK;
    }

    bool wait() const { return WaitForSingleObject(m_done, 3000) == WAIT_OBJECT_0; }

private:
    HANDLE m_done;
};

// everything but this app, windows 10 from 2004 on
ComPtr<IAudioClient> othersOnly()
{
    AUDIOCLIENT_ACTIVATION_PARAMS params {};
    params.ActivationType = AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK;
    params.ProcessLoopbackParams.ProcessLoopbackMode = PROCESS_LOOPBACK_MODE_EXCLUDE_TARGET_PROCESS_TREE;
    params.ProcessLoopbackParams.TargetProcessId = GetCurrentProcessId();
    PROPVARIANT value {};
    value.vt = VT_BLOB;
    value.blob.cbSize = sizeof(params);
    value.blob.pBlobData = reinterpret_cast<BYTE*>(&params);

    auto handler = Microsoft::WRL::Make<Activated>();
    ComPtr<IActivateAudioInterfaceAsyncOperation> operation;
    if (!handler || FAILED(ActivateAudioInterfaceAsync(VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK, __uuidof(IAudioClient),
                                                       &value, handler.Get(), &operation)) || !handler->wait()) {
        return {};
    }
    HRESULT result = E_FAIL;
    ComPtr<IUnknown> found;
    ComPtr<IAudioClient> client;
    if (FAILED(operation->GetActivateResult(&result, &found)) || FAILED(result) || FAILED(found.As(&client))) {
        return {};
    }
    return client;
}

bool named(const ComPtr<IMMDevice>& device, std::wstring* name)
{
    LPWSTR id = nullptr;
    if (name && SUCCEEDED(device->GetId(&id))) {
        *name = id;
        CoTaskMemFree(id);
    }
    return true;
}

// all of the speakers, name is which ones
ComPtr<IAudioClient> speakers(std::wstring* name = nullptr, bool onlyName = false)
{
    ComPtr<IMMDeviceEnumerator> devices;
    ComPtr<IMMDevice> device;
    ComPtr<IAudioClient> client;
    if (FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&devices)))
        || FAILED(devices->GetDefaultAudioEndpoint(eRender, eConsole, &device))
        || !named(device, name) || onlyName || FAILED(device->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, &client))) {
        return {};
    }
    return client;
}

// the name windows shows, its own header for it wants too many others
constexpr PROPERTYKEY FRIENDLY_NAME { { 0xa45c254e, 0xdf1c, 0x4efd, { 0x80, 0x20, 0x67, 0xd1, 0x46, 0xa8, 0x50, 0xe0 } }, 14 };

// ids are plain ascii, names are not
std::string narrow(const wchar_t* text)
{
    const int size = WideCharToMultiByte(CP_UTF8, 0, text, -1, nullptr, 0, nullptr, nullptr);
    std::string result(size > 0 ? size - 1 : 0, 0);
    if (size > 1) {
        WideCharToMultiByte(CP_UTF8, 0, text, -1, result.data(), size, nullptr, nullptr);
    }
    return result;
}

ComPtr<IAudioClient> microphone(const std::string& id)
{
    ComPtr<IMMDeviceEnumerator> devices;
    ComPtr<IMMDevice> device;
    ComPtr<IAudioClient> client;
    if (FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&devices)))
        || FAILED(devices->GetDevice(std::wstring(id.begin(), id.end()).c_str(), &device))
        || FAILED(device->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, &client))) {
        return {};
    }
    return client;
}

ComPtr<IAudioCaptureClient> open(const ComPtr<IAudioClient>& client, double rate, HANDLE came, bool loopback)
{
    WAVEFORMATEX format {};
    format.wFormatTag = WAVE_FORMAT_IEEE_FLOAT;
    format.nChannels = SideCapture::CHANNELS;
    format.nSamplesPerSec = DWORD(std::lround(rate));
    format.wBitsPerSample = 32;
    format.nBlockAlign = WORD(format.nChannels * sizeof(float));
    format.nAvgBytesPerSec = format.nSamplesPerSec * format.nBlockAlign;

    ComPtr<IAudioCaptureClient> capture;
    constexpr REFERENCE_TIME LENGTH = 2000000; // 0.2 s
    const DWORD flags = (loopback ? AUDCLNT_STREAMFLAGS_LOOPBACK : 0) | AUDCLNT_STREAMFLAGS_EVENTCALLBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
    if (!client || FAILED(client->Initialize(AUDCLNT_SHAREMODE_SHARED, flags, LENGTH, 0, &format, nullptr))
        || FAILED(client->SetEventHandle(came))
        || FAILED(client->GetService(IID_PPV_ARGS(&capture))) || FAILED(client->Start())) {
        return {};
    }
    return capture;
}
}

std::vector<SideCapture::Microphone> SideCapture::microphones()
{
    std::vector<Microphone> result;
    const HRESULT com = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    {
        ComPtr<IMMDeviceEnumerator> devices;
        ComPtr<IMMDeviceCollection> all;
        UINT count = 0;
        if (SUCCEEDED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&devices)))
            && SUCCEEDED(devices->EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE, &all))) {
            all->GetCount(&count);
        }
        const auto idOf = [](const ComPtr<IMMDevice>& device) {
            LPWSTR id = nullptr;
            std::string text;
            if (device && SUCCEEDED(device->GetId(&id))) {
                text = narrow(id);
                CoTaskMemFree(id);
            }
            return text;
        };
        std::string usual;
        if (count) {
            ComPtr<IMMDevice> device;
            if (SUCCEEDED(devices->GetDefaultAudioEndpoint(eCapture, eConsole, &device))) {
                usual = idOf(device);
            }
        }
        for (UINT i = 0; i < count; ++i) {
            ComPtr<IMMDevice> device;
            ComPtr<IPropertyStore> about;
            PROPVARIANT name;
            PropVariantInit(&name);
            if (SUCCEEDED(all->Item(i, &device)) && SUCCEEDED(device->OpenPropertyStore(STGM_READ, &about))
                && SUCCEEDED(about->GetValue(FRIENDLY_NAME, &name)) && name.vt == VT_LPWSTR) {
                const std::string id = idOf(device);
                result.push_back({ id, narrow(name.pwszVal), id == usual });
            }
            PropVariantClear(&name);
        }
    }
    if (SUCCEEDED(com)) {
        CoUninitialize();
    }
    return result;
}

void SideCapture::run()
{
    const HRESULT com = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    DWORD task = 0;
    const HANDLE fast = AvSetMmThreadCharacteristicsW(L"Pro Audio", &task);
    const HANDLE came = CreateEventW(nullptr, FALSE, FALSE, nullptr);

    while (!m_stop) {
        ComPtr<IAudioClient> client = m_othersOnly ? othersOnly() : nullptr;
        if (!m_microphone.empty()) {
            client = microphone(m_microphone);
        }
        ComPtr<IAudioCaptureClient> capture = open(client, m_rate, came, m_microphone.empty());
        // the others come from every speaker there is, no need to look which one is in use
        std::wstring name;
        if (!capture && m_microphone.empty()) {
            client = speakers(&name);
            capture = open(client, m_rate, came, true);
        }

        bool alive = capture != nullptr;
        UINT64 ends = 0;
        ULONGLONG looked = GetTickCount64();
        while (alive && !m_stop) {
            UINT32 next = 0;
            while (SUCCEEDED(capture->GetNextPacketSize(&next)) && next > 0) {
                BYTE* data = nullptr;
                UINT32 frames = 0;
                DWORD flags = 0;
                UINT64 at = 0;
                if (FAILED(capture->GetBuffer(&data, &frames, &flags, nullptr, &at))) {
                    break;
                }
                // lost pieces of the others stay as short silence, else everything after them would come too early
                if (m_othersOnly && name.empty() && ends && at > ends + 40000 && at < ends + 5000000) {
                    push(nullptr, size_t((at - ends) * m_rate / 1e7));
                }
                ends = at + UINT64(frames * 1e7 / m_rate);
                push(flags & AUDCLNT_BUFFERFLAGS_SILENT ? nullptr : reinterpret_cast<const float*>(data), frames);
                capture->ReleaseBuffer(frames);
            }
            // other headphones were plugged in or picked, or the microphone was pulled out, it has to be opened again
            if (GetTickCount64() - looked > 500) {
                looked = GetTickCount64();
                UINT32 padding = 0;
                std::wstring now = name;
                if (!name.empty()) {
                    speakers(&now, true);
                }
                alive = now == name && client->GetCurrentPadding(&padding) != AUDCLNT_E_DEVICE_INVALIDATED;
            }
            WaitForSingleObject(came, 20);
        }
        if (client && capture) {
            client->Stop();
        }
        capture.Reset();
        client.Reset();
        for (int i = 0; i < 25 && !m_stop && !alive; ++i) {
            Sleep(10);
        }
    }

    CloseHandle(came);
    if (fast) {
        AvRevertMmThreadCharacteristics(fast);
    }
    if (SUCCEEDED(com)) {
        CoUninitialize();
    }
}

#else

std::vector<SideCapture::Microphone> SideCapture::microphones()
{
    return {};
}

void SideCapture::run()
{
}

#endif
