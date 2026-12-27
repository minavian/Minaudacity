// what the installer shows instead of the usual wizard. a record button opens into a window, sound runs out of it and becomes the
// name. pressed, the name is sound again, and the button records it back letter by letter, that's how far the install is.
// a windows w/o webview2 gets it downloaded, the button is a glass then and the sound rains into it until it's full.
// the setup itself is still inno setup, started a second time w/o a window, see Minaudacity.iss
// started by the app itself (/now) nobody has to press anything, it updates, opens the app again and is gone
// Owner: Mina Vian. GPL-3.0, like the rest

#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#define UNICODE
#include <windows.h>
#include <windowsx.h>
#include <shellapi.h>
#include <shobjidl.h>
#include <softpub.h>
#include <wintrust.h>
#include <d3d11.h>
#include <dxgi1_3.h>
#include <d2d1_1.h>
#include <d2d1effects.h>
#include <dwrite_3.h>
#include <dcomp.h>
#include <wrl/client.h>
#include <algorithm>
#include <cmath>
#include <memory>
#include <string>
#include <vector>

using Microsoft::WRL::ComPtr;
extern "C" IMAGE_DOS_HEADER __ImageBase;

namespace {
constexpr float W = 760, H = 412, EDGE = 48;            // the window, and the room around it for its shadow
constexpr float X0 = 52, MID = 184, SIZE = 104;         // the name
constexpr float CX = 628, R = 76, SMALL = 17;           // the button, and how small it gets while it records
constexpr float PILL = 324, LEGAL = 374;                 // the folder, and the small print
constexpr float LOUD = 132, TAIL = 96;                  // how high the sound goes, and how long it takes behind the button until it's a letter
constexpr float SLIT = .16f;                            // up to here a stroke is still the letter, only the gaps open
constexpr UINT TOLD = WM_APP + 1;                       // the setup says how far it is
constexpr float FULL = 1.12f;                           // the glass, a bit over the edge
enum Part { FILES, FILES_FIRST, LOADING, SETTING, OFFLINE, REFUSED };

// how loud somebody is, taken from a real recording
const unsigned char VOICE[] = { 3, 18, 33, 62, 89, 92, 76, 55, 51, 46, 46, 37, 27, 41, 52, 56, 42, 39, 46, 38, 32, 45, 59, 41, 30, 38, 46, 46, 49, 44, 35, 35, 70, 73,
                                83, 88, 86, 76, 64, 43, 27, 12, 8, 12, 18, 20, 13, 42, 58, 72, 75, 60, 64, 54, 40, 37, 21, 9, 12, 27, 58, 54, 51, 21, 17, 15, 12, 33, 52, 68, 52, 45,
                                54, 60, 53, 78, 71, 63, 71, 65, 47, 32, 43, 52, 45, 45, 54, 36, 47, 65, 74, 87, 81, 74, 88, 64, 68, 52, 37, 26, 23, 13, 24, 44, 39, 53, 48, 47, 37,
                                61, 68, 68, 77, 67, 45, 19, 9, 11, 15, 31, 45, 81, 54, 42, 41, 22, 18, 32, 14, 10 };

float mix(float a, float b, float t) { return a + (b - a) * t; }
float hold(float t) { return std::min(1.f, std::max(0.f, t)); }
float soft(float t) { t = hold(t); return t * t * (3 - 2 * t); }
float dice(int a, int b) { const double x = std::sin(a * 127.1 + b * 311.7) * 43758.5453; return float(x - std::floor(x)); }
float wander(int i, float t) { const int n = int(std::floor(t)); return mix(dice(i, n), dice(i, n + 1), soft(t - n)); }

// starts from rest and lands softly, never goes past where it wants to be
struct Spring {
    float x = 0, to = 0, k = 12, v = 0;
    bool step(float dt)
    {
        const float d = x - to, e = std::exp(-k * dt), c = (v + k * d) * dt;
        x = to + (d + c) * e;
        v = (v - k * c) * e;
        if (std::fabs(x - to) < .0008f * std::max(1.f, std::fabs(to)) && std::fabs(v) < .01f * std::max(1.f, std::fabs(to))) {
            x = to; v = 0;
            return false;
        }
        return true;
    }
    void jump(float t) { x = to = t; v = 0; }
};

// where it goes. always a folder of its own, what's in {app}\bin gets replaced by an update
bool ours(const std::wstring& f) { return GetFileAttributesW((f + L"\\bin\\Minaudacity4.exe").c_str()) != INVALID_FILE_ATTRIBUTES; }
bool taken(const std::wstring& f)
{
    if (GetFileAttributesW(f.c_str()) == INVALID_FILE_ATTRIBUTES || ours(f)) return false;
    WIN32_FIND_DATAW d;
    const HANDLE h = FindFirstFileW((f + L"\\*").c_str(), &d);
    if (h == INVALID_HANDLE_VALUE) return true;
    bool any = false;
    do any |= wcscmp(d.cFileName, L".") && wcscmp(d.cFileName, L".."); while (!any && FindNextFileW(h, &d));
    FindClose(h);
    return any;
}
std::wstring own(std::wstring f)
{
    while (!f.empty() && f.back() == L'\\') f.pop_back();
    const size_t cut = f.find_last_of(L'\\');
    if (cut != std::wstring::npos && !_wcsicmp(f.c_str() + cut + 1, L"Minaudacity") && !taken(f)) return f;
    const std::wstring in = f + L"\\Minaudacity";
    return taken(in) ? in + L" app" : in;
}
// 0 fine, 1 windows doesn't let anybody write there, 2 too full
int fits(const std::wstring& f)
{
    std::wstring up = f;
    while (GetFileAttributesW(up.c_str()) == INVALID_FILE_ATTRIBUTES) { const size_t cut = up.find_last_of(L'\\'); if (cut == std::wstring::npos) return 1; up.resize(cut); }
    up += L'\\';
    // a folder, not a file, those aren't allowed right on c:
    const std::wstring probe = up + L"minaudacity-" + std::to_wstring(GetTickCount64());
    if (!CreateDirectoryW(probe.c_str(), nullptr)) return 1;
    RemoveDirectoryW(probe.c_str());
    ULARGE_INTEGER room;
    return GetDiskFreeSpaceExW(up.c_str(), &room, nullptr, nullptr) && room.QuadPart < 400ull << 20 ? 2 : 0;
}
// the drive and where it ends, the middle is of no use to anybody
std::wstring brief(const std::wstring& f)
{
    if (f.size() <= 40) return f;
    const size_t a = f.find(L'\\'), b = f.find_last_of(L'\\'), c = b == std::wstring::npos || !b ? b : f.find_last_of(L'\\', b - 1);
    if (a == std::wstring::npos || c == std::wstring::npos || c <= a) return f.substr(0, 14) + L"…" + f.substr(f.size() - 24);
    std::wstring end = f.substr(c);
    if (end.size() > 36) end = end.substr(0, 14) + L"…" + end.substr(end.size() - 20);
    return f.substr(0, a + 1) + L"…" + end;
}

struct Run { float a, b, off; };
struct Column { int i; float x; std::vector<Run> runs; float ink = 0, near_ = 0, loud = 0; Spring v, amp, seen; };

enum State { READY, RUNNING, DONE, FAILED, CLOSING };

struct Screen {
    std::wstring setup, app;
    bool update = false, now = false, waits = false, dark = true, still = false, film = false, shown = false, over = false, overShut = false, overPill = false, down = false, downShut = false, downPill = false, drag = false, quit = false;
    HWND hwnd = nullptr, key = nullptr, folder = nullptr;
    HANDLE process = nullptr;
    State state = READY;
    float s = 1, clock = 0, since = 0, told = 0, came = 0, poured = 0;
    bool ended_ = false, glass = false;
    int phase = FILES, P = 4, S = 2, cardW = 0, cardH = 0, edge = 0;
    POINT from {}, at {};
    float wide = 480;

    ComPtr<ID3D11Device> d3d;
    ComPtr<ID2D1Factory1> factory;
    ComPtr<ID2D1Device> device;
    ComPtr<ID2D1DeviceContext> g;
    ComPtr<IDXGISwapChain1> chain;
    ComPtr<IDCompositionDevice> comp;
    ComPtr<IDCompositionTarget> target;
    ComPtr<IDCompositionVisual> visual;
    ComPtr<ID2D1Bitmap1> back, word, plate, read;
    ComPtr<IDWriteFactory5> write;
    ComPtr<IDWriteFontCollection1> fonts;
    ComPtr<ID2D1SolidColorBrush> brush;
    ComPtr<ID2D1Effect> shade;

    std::vector<Column> cols;
    Spring card { 0, 0, 8.5f }, disc { 0, 0, 15 }, place { CX, CX, 7 }, far_ { 0, 0, 3.2f }, label { 0, 0, 14 }, shut { 0, 0, 14 }, hover { 0, 0, 16 }, line { 0, 0, 14 }, legal { 0, 0, 9 };
    Spring pill { 0, 0, 9 }, path { 0, 0, 16 }, long_ { 0, 0, 11 }, onPill { 0, 0, 16 }, onX { 0, 0, 16 };
    Spring level { FULL, FULL, 5 }, rain { 0, 0, 7 }, number { 0, 0, 12 }, inner { 0, 0, 9 }, digits { 0, 0, 12 };
    std::wstring said, want, says_, where, whereTo;

    struct Color { float r, g, b; };
    static Color hex(unsigned c) { return { (c >> 16 & 255) / 255.f, (c >> 8 & 255) / 255.f, (c & 255) / 255.f }; }
    Color ground, ink, ink2, ink3, ball, pastel = hex(0xffa9c6), onPastel = hex(0x161615);
    void paint(Color c, float a = 1) { brush->SetColor(D2D1::ColorF(c.r, c.g, c.b, a)); }

    // ---- what it's made with
    void colors()
    {
        DWORD light = 0, size = sizeof light;
        RegGetValueW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize", L"AppsUseLightTheme", RRF_RT_REG_DWORD, nullptr, &light, &size);
        if (!film) dark = !light;
        ground = hex(dark ? 0x121211 : 0xeeece7); ink = hex(dark ? 0xf4f3f0 : 0x161615); ink2 = hex(dark ? 0xaba9a2 : 0x5a5853); ink3 = hex(dark ? 0x85837c : 0x76746d);
        const float a = dark ? .1f : .06f;
        ball = { mix(ground.r, ink.r, a), mix(ground.g, ink.g, a), mix(ground.b, ink.b, a) };
    }
    bool open()
    {
        HRESULT ok = E_FAIL;
        for (D3D_DRIVER_TYPE type : { D3D_DRIVER_TYPE_HARDWARE, D3D_DRIVER_TYPE_WARP }) {
            ok = D3D11CreateDevice(nullptr, type, nullptr, D3D11_CREATE_DEVICE_BGRA_SUPPORT, nullptr, 0, D3D11_SDK_VERSION, &d3d, nullptr, nullptr);
            if (SUCCEEDED(ok)) break;
        }
        ComPtr<IDXGIDevice1> dxgi;
        if (FAILED(ok) || FAILED(d3d.As(&dxgi))) return false;
        dxgi->SetMaximumFrameLatency(1);
        if (FAILED(D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, factory.ReleaseAndGetAddressOf()))) return false;
        if (FAILED(factory->CreateDevice(dxgi.Get(), &device)) || FAILED(device->CreateDeviceContext(D2D1_DEVICE_CONTEXT_OPTIONS_NONE, &g))) return false;
        if (FAILED(g->CreateSolidColorBrush(D2D1::ColorF(0), &brush)) || FAILED(g->CreateEffect(CLSID_D2D1Shadow, &shade))) return false;
        if (FAILED(DWriteCreateFactory(DWRITE_FACTORY_TYPE_ISOLATED, __uuidof(IDWriteFactory5), reinterpret_cast<IUnknown**>(write.GetAddressOf())))) return false;
        ComPtr<IDWriteInMemoryFontFileLoader> loader;
        ComPtr<IDWriteFontSetBuilder1> set;
        if (FAILED(write->CreateInMemoryFontFileLoader(&loader)) || FAILED(write->RegisterFontFileLoader(loader.Get())) || FAILED(write->CreateFontSetBuilder(&set))) return false;
        for (int id : { 1, 2 }) {
            const HMODULE me = reinterpret_cast<HMODULE>(&__ImageBase);
            const HRSRC res = FindResourceW(me, MAKEINTRESOURCEW(id), RT_RCDATA);
            if (!res) return false;
            ComPtr<IDWriteFontFile> file;
            if (FAILED(loader->CreateInMemoryFontFileReference(write.Get(), LockResource(LoadResource(me, res)), SizeofResource(me, res), nullptr, &file)) || FAILED(set->AddFontFile(file.Get()))) return false;
        }
        ComPtr<IDWriteFontSet> done;
        return SUCCEEDED(set->CreateFontSet(&done)) && SUCCEEDED(write->CreateFontCollectionFromFontSet(done.Get(), &fonts));
    }
    ComPtr<IDWriteTextLayout> text(const std::wstring& t, float size, float spacing, bool name = false, float width = 2000)
    {
        ComPtr<IDWriteTextFormat> format;
        ComPtr<IDWriteTextLayout> out;
        write->CreateTextFormat(name ? L"Mina Name" : L"Mina Text", fonts.Get(), DWRITE_FONT_WEIGHT_NORMAL, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, size, L"en-us", &format);
        write->CreateTextLayout(t.c_str(), UINT32(t.size()), format.Get(), width, 400, &out);
        ComPtr<IDWriteTextLayout1> more;
        if (SUCCEEDED(out.As(&more))) more->SetCharacterSpacing(0, spacing * size, 0, { 0, UINT32(t.size()) });
        return out;
    }
    static float base(IDWriteTextLayout* t) { DWRITE_LINE_METRICS m; UINT32 n; t->GetLineMetrics(&m, 1, &n); return m.baseline; }
    static float width(IDWriteTextLayout* t) { DWRITE_TEXT_METRICS m; t->GetMetrics(&m); return m.width; }

    D2D1_MATRIX_3X2_F px() const { return D2D1::Matrix3x2F::Translation(float(edge), float(edge)); }
    D2D1_MATRIX_3X2_F dip() const { return D2D1::Matrix3x2F::Scale(s, s) * D2D1::Matrix3x2F::Translation(float(edge), float(edge)); }

    // ---- the name is drawn once and then read, column by column, where there is ink
    bool measure(float scale)
    {
        s = scale; edge = int(std::ceil(EDGE * s)); cardW = int(std::round(W * s)); cardH = int(std::round(H * s));
        P = std::max(4, int(std::round(SIZE * s / 28))); S = P - 2 * std::max(1, int(std::round(P * .17f)));
        const auto kind = D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED);
        const D2D1_SIZE_U size { UINT32(cardW), UINT32(cardH) };
        back.Reset(); plate.Reset(); g->SetTarget(nullptr);
        if (film) {
            if (FAILED(g->CreateBitmap({ UINT32(cardW + 2 * edge), UINT32(cardH + 2 * edge) }, nullptr, 0, D2D1::BitmapProperties1(D2D1_BITMAP_OPTIONS_TARGET, kind), &back))) return false;
        } else {
            if (!chain) {
                ComPtr<IDXGIDevice> dxgi; ComPtr<IDXGIAdapter> adapter; ComPtr<IDXGIFactory2> maker;
                d3d.As(&dxgi); dxgi->GetAdapter(&adapter); adapter->GetParent(IID_PPV_ARGS(&maker));
                DXGI_SWAP_CHAIN_DESC1 desc {};
                desc.Width = cardW + 2 * edge; desc.Height = cardH + 2 * edge; desc.Format = DXGI_FORMAT_B8G8R8A8_UNORM; desc.SampleDesc.Count = 1;
                desc.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT; desc.BufferCount = 2; desc.SwapEffect = DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL; desc.AlphaMode = DXGI_ALPHA_MODE_PREMULTIPLIED;
                if (FAILED(maker->CreateSwapChainForComposition(d3d.Get(), &desc, nullptr, &chain))) return false;
                if (FAILED(DCompositionCreateDevice(dxgi.Get(), IID_PPV_ARGS(&comp))) || FAILED(comp->CreateTargetForHwnd(hwnd, TRUE, &target)) || FAILED(comp->CreateVisual(&visual))) return false;
                visual->SetContent(chain.Get()); target->SetRoot(visual.Get()); comp->Commit();
            } else if (FAILED(chain->ResizeBuffers(0, cardW + 2 * edge, cardH + 2 * edge, DXGI_FORMAT_UNKNOWN, 0))) return false;
            ComPtr<IDXGISurface> surface;
            if (FAILED(chain->GetBuffer(0, IID_PPV_ARGS(&surface)))) return false;
            if (FAILED(g->CreateBitmapFromDxgiSurface(surface.Get(), D2D1::BitmapProperties1(D2D1_BITMAP_OPTIONS_TARGET | D2D1_BITMAP_OPTIONS_CANNOT_DRAW, kind), &back))) return false;
        }
        ComPtr<ID2D1Bitmap1> copy;
        word.Reset();
        if (FAILED(g->CreateBitmap(size, nullptr, 0, D2D1::BitmapProperties1(D2D1_BITMAP_OPTIONS_TARGET, kind), &word))) return false;
        if (FAILED(g->CreateBitmap(size, nullptr, 0, D2D1::BitmapProperties1(D2D1_BITMAP_OPTIONS_CPU_READ | D2D1_BITMAP_OPTIONS_CANNOT_DRAW, kind), &copy))) return false;
        const auto name = text(L"Minaudacity", SIZE, -.055f, true);
        wide = width(name.Get()) + .055f * SIZE;
        g->SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);
        g->SetTarget(word.Get()); g->BeginDraw(); g->Clear(D2D1::ColorF(0, 0)); g->SetTransform(D2D1::Matrix3x2F::Scale(s, s));
        paint(ink); g->DrawTextLayout({ X0, MID + SIZE * .727f / 2 - base(name.Get()) }, name.Get(), brush.Get());
        if (FAILED(g->EndDraw())) return false;
        g->SetTarget(nullptr);
        D2D1_MAPPED_RECT m;
        if (FAILED(copy->CopyFromBitmap(nullptr, word.Get(), nullptr)) || FAILED(copy->Map(D2D1_MAP_OPTIONS_READ, &m))) return false;
        const auto old = std::move(cols);
        cols.clear();
        const float whole = 255.f;
        for (int i = int(std::floor((X0 - 2) * s / P)); (i + 1) * P < CX * s; ++i) {
            Column c; c.i = i; c.x = float(i * P);
            bool on = false; float a = 0, was = 0;
            for (int y = 0; y <= cardH; ++y) {
                float v = 0;
                if (y < cardH) for (int j = (P - S) / 2; j < (P - S) / 2 + S; ++j) if (i * P + j < cardW) v += m.bits[y * m.pitch + (i * P + j) * 4 + 3];
                v /= whole * S;
                if (!on && v >= .5f) { on = true; a = y + 1 - v - was; }
                else if (on && v < .5f) { on = false; const float b = y - 1 + was + v; c.runs.push_back({ a, b, c.ink }); c.ink += b - a; }
                was = v;
            }
            const size_t n = cols.size();
            c.loud = std::max(.12f, VOICE[size_t(n * (4 / s) * P / 4 / 4.f) % sizeof VOICE] / 100.f);
            c.v.k = 12; c.amp.k = 15; c.seen.k = 18;
            c.v.jump(1); c.amp.jump(0); c.seen.jump(0);
            if (!old.empty()) { const Column& o = old[std::min(old.size() - 1, n * old.size() / std::max<size_t>(1, size_t((CX - X0) * s / P)))]; c.v = o.v; c.amp = o.amp; c.seen = o.seen; }
            cols.push_back(std::move(c));
        }
        copy->Unmap();
        // the sound is as loud as there is ink when it's still close to being a letter
        for (int i = 0; i < int(cols.size()); ++i) {
            float sum = 0, all = 0;
            for (int j = -5; j <= 5; ++j) { const float w = std::exp(-(j / 2.f) * (j / 2.f)); all += w; if (i + j >= 0 && i + j < int(cols.size())) sum += w * cols[i + j].ink; }
            cols[i].near_ = sum / all;
        }
        return true;
    }

    // ---- what happens
    // a download can take a while, so that one can be left
    bool stops() const { return state != RUNNING || (glass && phase == LOADING); }
    std::wstring button() const { return state == DONE ? L"Open" : state == FAILED ? L"Again" : update ? L"Update" : L"Install"; }
    void tell(const std::wstring& t) { want = t; if (key) SetWindowTextW(key, (button() + L" Minaudacity. " + t).c_str()); }
    bool busy() const
    {
        const HANDLE f = CreateFileW((app + L"\\bin\\Minaudacity4.exe").c_str(), GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, 0, nullptr);
        if (f != INVALID_HANDLE_VALUE) { CloseHandle(f); return false; }
        return GetLastError() == ERROR_SHARING_VIOLATION;
    }
    void go(State to) { state = to; since = clock; }
    void place_(const std::wstring& f) { app = f; whereTo = brief(f); if (folder) SetWindowTextW(folder, (L"Folder, " + f).c_str()); }
    void pick()
    {
        if (update || (state != READY && state != FAILED)) return;
        ComPtr<IFileOpenDialog> ask;
        if (FAILED(CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&ask)))) return;
        DWORD o = 0; ask->GetOptions(&o); ask->SetOptions(o | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST);
        ask->SetTitle(L"Where should Minaudacity go?"); ask->SetOkButtonLabel(L"Put it here");
        std::wstring up = app;
        while (GetFileAttributesW(up.c_str()) == INVALID_FILE_ATTRIBUTES && up.find(L'\\') != std::wstring::npos) up.resize(up.find_last_of(L'\\'));
        ComPtr<IShellItem> start, got;
        if (SUCCEEDED(SHCreateItemFromParsingName(up.c_str(), nullptr, IID_PPV_ARGS(&start)))) ask->SetFolder(start.Get());
        PWSTR name = nullptr;
        if (FAILED(ask->Show(hwnd)) || FAILED(ask->GetResult(&got)) || FAILED(got->GetDisplayName(SIGDN_FILESYSPATH, &name))) return;
        const std::wstring to = own(name);
        CoTaskMemFree(name);
        const int no = fits(to);
        if (no) return tell(no == 1 ? L"Windows protects that folder, pick another one." : L"That disk is too full, pick another one.");
        place_(to);
        tell(L"Record, cut and export sound.");
    }
    void press()
    {
        if (state == DONE) {
            if (!film) ShellExecuteW(hwnd, nullptr, (app + L"\\bin\\Minaudacity4.exe").c_str(), nullptr, (app + L"\\bin").c_str(), SW_SHOWNORMAL);
            return go(CLOSING);
        }
        if ((state != READY && state != FAILED) || clock < .5f) return;
        // goes on by itself once it's closed, see WM_TIMER
        waits = !film && busy();
        if (waits) {
            SetTimer(hwnd, 1, 250, nullptr);
            // it's on its way out, no need to tell
            if (!now || clock > 6) tell(L"Minaudacity is open. Close it and this goes on.");
            return;
        }
        told = came = 0; phase = FILES; far_.jump(0); ended_ = glass = false;
        if (!film) {
            std::wstring line = L"\"" + setup + L"\" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /DIR=\"" + app + L"\" /screen=" + std::to_wstring(reinterpret_cast<UINT_PTR>(hwnd));
            STARTUPINFOW si { sizeof si };
            PROCESS_INFORMATION pi {};
            if (!CreateProcessW(setup.c_str(), line.data(), nullptr, nullptr, FALSE, 0, nullptr, nullptr, &si, &pi)) { go(FAILED); return tell(L"That didn’t start. Nothing was changed."); }
            CloseHandle(pi.hThread);
            process = pi.hProcess;
        }
        go(RUNNING);
        tell(update ? L"Updating" : L"Installing");
    }
    void ended(DWORD code)
    {
        if (process) CloseHandle(process);
        process = nullptr;
        if (code == 0 && phase < OFFLINE) { ended_ = true; return; }
        go(FAILED);
        tell(phase == OFFLINE ? L"One part has to come from the internet. Connect, then press Again." : phase == REFUSED ? L"Windows didn’t take that part. Restart it, then try again." : L"That didn’t work. Press Again to give it another try.");
    }

    // the last bit of it nobody would see, but it would leave a rim around the button
    float opened() const { return hold((card.x - .015f) / .985f); }
    bool step(float dt)
    {
        if (still) dt = 5;
        clock += dt;
        const float t = clock - since;
        if (process) { DWORD code = 0; if (WaitForSingleObject(process, 0) == WAIT_OBJECT_0) { GetExitCodeProcess(process, &code); ended(code); } }

        const bool closing = state == CLOSING, run = state == RUNNING;
        // ---- how far, always a bit on the move so nobody thinks it stopped
        if (run) {
            // the first file is the biggest and for its first seconds nothing is told, it goes on slowly by itself then
            const float alone = .3f * (1 - std::exp(-std::max(0.f, t - .85f) / 5));
            const float seen = ended_ || phase >= LOADING ? 1 : std::max(alone, .02f + told * .95f);
            far_.to = std::max(far_.to, seen);
            // the whole way takes at least this long, or nobody sees it happen
            far_.to = std::min(far_.to, hold((t - .85f) / 2.4f));
        }
        far_.k = (ended_ || phase >= LOADING) && t > 3 ? 6.5f : 3.2f;
        bool moves = far_.step(dt);
        const bool gone = run && t > .8f;
        place.to = run ? mix(X0 + SMALL, CX, far_.x) : CX;
        place.k = gone && t > 1.7f ? 16.f : 7.f;
        moves |= place.step(dt);
        const bool there = run && far_.x > .999f && std::fabs(place.x - CX) < 1;
        // ---- the glass. it empties, fills up w/ what comes in, and is the button again
        if (there && phase >= LOADING && !glass) { glass = true; poured = clock; }
        const float in_ = clock - poured;
        const bool pours = glass && run && phase == LOADING && !ended_;
        level.to = pours && disc.x > R - 14 ? came * .985f : FULL; level.k = pours && in_ < 1.6f ? 4.2f : 5.5f; moves |= level.step(dt);
        rain.to = pours && in_ > .7f ? 1.f : 0; rain.k = rain.to > 0 ? 5.f : 10.f; moves |= rain.step(dt);
        number.to = pours && in_ > 1.1f ? 1.f : 0; moves |= number.step(dt);
        inner.to = glass && run && !pours && level.x > 1 && number.x < .04f ? 1.f : 0; moves |= inner.step(dt);
        if (there && ended_ && (!glass || (level.x > 1.08f && in_ > 1.4f))) { go(DONE); tell(now ? L"All new. Here it comes." : L"It’s in. You’ll find it in the Start menu too."); }
        // nobody has to press it
        if (now && state == READY && !waits && clock > 1.6f) press();
        if (now && state == DONE && t > 1.1f) press();
        moves |= now && (state == READY || state == DONE);

        disc.to = closing && opened() <= 0 ? 0 : run && !glass ? SMALL : R;
        disc.k = run ? (glass ? 9.f : 7.5f) : closing ? 18.f : state == DONE ? 9.f : 14.f;
        moves |= disc.step(dt);
        card.to = closing ? 0 : clock > .2f ? 1.f : 0;
        card.k = closing ? 12.f : 8.f;
        moves |= card.step(dt);
        const bool in = clock > .95f && !closing;
        line.to = in && said == want ? 1.f : 0; line.k = line.to > 0 ? 9.f : 16.f; moves |= line.step(dt);
        if (said != want && line.x < .02f) { said = want; moves = true; }
        legal.to = clock > 1.18f && !closing ? 1.f : 0; legal.k = closing ? 18.f : 8.f; moves |= legal.step(dt);
        shut.to = clock > 1.3f && !closing && (!run || stops()) ? 1.f : 0; moves |= shut.step(dt);
        // ---- the folder, as wide as its words
        pill.to = !update && clock > 1.05f && (state == READY || state == FAILED) ? 1.f : 0; pill.k = pill.to > 0 ? 9.f : 18.f; moves |= pill.step(dt);
        path.to = where == whereTo ? 1.f : 0; moves |= path.step(dt);
        if (where != whereTo && path.x < .02f) { where = whereTo; const float w = width(text(where, 13, -.004f).Get()) + 50; if (long_.x <= 0) long_.jump(w); else long_.to = w; moves = true; }
        moves |= long_.step(dt);
        onPill.to = overPill || downPill || (folder && GetFocus() == folder) ? 1.f : 0; moves |= onPill.step(dt);
        moves |= digits.step(dt);
        onX.to = overShut || downShut ? 1.f : 0; moves |= onX.step(dt);
        hover.to = (over || down) && state != RUNNING && !closing ? (down ? -.6f : 1.f) : 0; moves |= hover.step(dt);
        if (says_ != button() && label.x < .02f) says_ = button();
        label.to = !run && !closing && clock > .4f && says_ == button() && disc.x > R - 9 && inner.x < .04f && number.x < .04f && level.x > 1 ? 1.f : 0; label.k = run || closing ? 34.f : 11.f; moves |= label.step(dt);

        // ---- and every stroke of the name knows by itself what it wants to be
        for (Column& c : cols) {
            const float x = (c.x + P / 2.f) / s, away = CX - R - x;
            if (closing) { c.seen.to = 0; c.seen.k = 24; }
            else if (glass) { c.v.to = 0; c.seen.to = 1; }
            else if (run) {
                const float d = place.x - x, hit = std::max(0.f, away) / 1150;
                if (!gone || (t < 1.7f && d < 0)) {
                    if (t > hit) { c.v.to = 1; c.amp.to = t < hit + .2f ? 1.f : 0; }
                    if (away < 0 || !c.ink) c.seen.to = t > hit ? 1.f : c.seen.to;
                } else if (d < 0) { c.v.to = 1; c.amp.to = 0; c.seen.to = 1; }
                else if (d < TAIL) { c.v.to = 1; c.amp.to = d > SMALL ? 1.f : .4f; }
                else { c.v.to = 0; c.amp.to = .5f; }
            } else if (state == READY) {
                const float hit = .5f + std::max(0.f, away) / 1000;
                if (clock > hit) { c.seen.to = 1; c.amp.to = clock < hit + .2f ? 1.f : .4f; if (clock > hit + .2f) c.v.to = 0; }
            } else { c.v.to = 0; c.seen.to = 1; }
            moves |= c.v.step(dt); moves |= c.amp.step(dt); moves |= c.seen.step(dt);
        }
        if (closing && opened() <= 0 && disc.x < 1) quit = true;
        return moves || run || clock < 1.8f || closing;
    }

    // ---- how it looks
    void bar(float x, float y, float w, float h) { h = std::max(h, w); g->FillRoundedRectangle({ { x, y, x + w, y + h }, w / 2, w / 2 }, brush.Get()); }
    void draw()
    {
        g->SetTarget(back.Get());
        g->BeginDraw();
        g->SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);
        g->SetTransform(D2D1::Matrix3x2F::Identity());
        g->Clear(D2D1::ColorF(0, 0));
        const float o = opened(), r = disc.x, X = place.x;
        const D2D1_ROUNDED_RECT shape { { mix(CX - r + 1, 0, o), mix(MID - r + 1, 0, o), mix(CX + r - 1, W, o), mix(MID + r - 1, H, o) }, mix(std::max(0.f, r - 1), 36, o), mix(std::max(0.f, r - 1), 36, o) };
        const bool full = o > .9995f;
        ComPtr<ID2D1Layer> layer;
        if (r > .5f && o > .001f) {
            if (full && plate) { g->DrawBitmap(plate.Get()); g->SetTransform(dip()); }
            else {
                ComPtr<ID2D1CommandList> list;
                g->CreateCommandList(&list);
                g->SetTarget(list.Get()); g->SetTransform(dip()); paint(ground); g->FillRoundedRectangle(shape, brush.Get()); list->Close();
                if (full) g->CreateBitmap(back->GetPixelSize(), nullptr, 0, D2D1::BitmapProperties1(D2D1_BITMAP_OPTIONS_TARGET, D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED)), &plate);
                shade->SetInput(0, list.Get());
                shade->SetValue(D2D1_SHADOW_PROP_BLUR_STANDARD_DEVIATION, 13 * s);
                shade->SetValue(D2D1_SHADOW_PROP_COLOR, D2D1::Vector4F(0, 0, 0, (dark ? .42f : .24f) * soft(o * 3)));
                for (ID2D1Bitmap1* to : { full ? plate.Get() : nullptr, back.Get() }) if (to) {
                    g->SetTarget(to); g->SetTransform(D2D1::Matrix3x2F::Identity());
                    if (to == plate.Get()) g->Clear(D2D1::ColorF(0, 0));
                    g->DrawImage(shade.Get(), D2D1::Point2F(0, 8 * s)); g->DrawImage(list.Get());
                }
                g->SetTransform(dip());
                ComPtr<ID2D1RoundedRectangleGeometry> cut;
                factory->CreateRoundedRectangleGeometry(shape, &cut);
                if (!full) { g->CreateLayer(&layer); g->PushLayer(D2D1::LayerParameters(D2D1::InfiniteRect(), cut.Get()), layer.Get()); }
            }
            inside(r, X);
            if (layer) g->PopLayer();
        }
        // ---- the button, it moves a little with what it records
        g->SetTransform(dip());
        const float rec = state == RUNNING && !glass ? soft((clock - since - .9f) / .5f) * 2.4f * wander(77, clock * 7) : 0, big = r + 3 * hover.x * soft((r - 40) / 30) + rec;
        if (level.x < FULL - .01f || rain.x > .004f || number.x > .004f) pour(X, big);
        else if (r > .3f) { paint(pastel); g->FillEllipse({ { X, MID }, big, big }, brush.Get()); }
        if (inner.x > .004f) for (int j = -8; j <= 8; ++j) {
            const float w = 3, h = w + 66 * (1 - j * j / 81.f) * (.2f + .8f * wander(j + 300, clock * 8)) * soft(inner.x);
            paint(onPastel, hold(inner.x)); bar(X + j * 6 - w / 2, MID - h / 2, w, h);
        }
        if (label.x > .004f && !says_.empty()) {
            const auto t = text(says_, 22, -.022f);
            paint(onPastel, hold(label.x));
            g->DrawTextLayout({ X - (width(t.Get()) + .022f * 22) / 2, MID + 8 - base(t.Get()) }, t.Get(), brush.Get());
        }
        g->EndDraw();
        g->SetTarget(nullptr);
    }
    ComPtr<ID2D1PathGeometry> sheet;
    ComPtr<ID2D1StrokeStyle> ends;
    ID2D1StrokeStyle* round_() { if (!ends) factory->CreateStrokeStyle(D2D1::StrokeStyleProperties(D2D1_CAP_STYLE_ROUND, D2D1_CAP_STYLE_ROUND, D2D1_CAP_STYLE_ROUND, D2D1_LINE_JOIN_ROUND), nullptr, 0, &ends); return ends.Get(); }
    // a quiet button, a bit lighter under the pointer
    void lift(float q, float a) { q *= .09f; paint({ mix(ball.r, ink.r, q), mix(ball.g, ink.g, q), mix(ball.b, ink.b, q) }, a); }
    // the glass, what falls into it, and how full it is
    void pour(float X, float r)
    {
        const float top = MID + r - hold(level.x / FULL) * FULL * 2 * r, calm = soft((FULL - level.x) / .2f) * soft(level.x / .05f + .4f);
        paint({ mix(ground.r, ink.r, .13f), mix(ground.g, ink.g, .13f), mix(ground.b, ink.b, .13f) }); g->FillEllipse({ { X, MID }, r, r }, brush.Get());
        for (int i = 0; i < 22 && rain.x > .004f; ++i) {
            const float t = clock / (.95f + .5f * dice(i, 5)) + dice(i, 9), p = t - std::floor(t), n = std::floor(t), x = X + (dice(i, int(n)) - .5f) * r * 1.25f, l = 9 + 17 * dice(i, int(n) + 40), floor_ = std::min(top, MID + std::sqrt(std::max(0.f, r * r - (x - X) * (x - X))) - l - 3);
            // the ones over the number go out before they reach it
            const float over = std::fabs(x - X) < 44 && top > MID - 26 ? hold(number.x) : 0, y = mix(MID - R - 84, std::max(floor_, MID - R + 6.f) + (floor_ < top ? 0 : 8), p * (.55f + .45f * p)), h = l * std::min(1.f, .3f + p);
            paint(ink, .85f * hold(rain.x) * soft(p / .3f) * mix(1, soft((MID - 16 - y - h) / 18), over));
            bar(x, y, 2.4f, h);
        }
        ComPtr<ID2D1PathGeometry> wave, full;
        ComPtr<ID2D1GeometrySink> k;
        ComPtr<ID2D1EllipseGeometry> round;
        factory->CreatePathGeometry(&wave); wave->Open(&k);
        k->BeginFigure({ X - r - 2, MID + r + 3 }, D2D1_FIGURE_BEGIN_FILLED);
        for (float x = -r - 2; x <= r + 2; x += 3) k->AddLine({ X + x, top + calm * (3.4f * std::sin(x * .052f + clock * 3.1f) + 2.1f * std::sin(x * .093f - clock * 4.3f)) });
        k->AddLine({ X + r + 2, MID + r + 3 }); k->EndFigure(D2D1_FIGURE_END_CLOSED); k->Close();
        factory->CreateEllipseGeometry({ { X, MID }, r, r }, &round);
        factory->CreatePathGeometry(&full); k.Reset(); full->Open(&k);
        wave->CombineWithGeometry(round.Get(), D2D1_COMBINE_MODE_INTERSECT, nullptr, .05f, k.Get()); k->Close();
        const auto t = text(std::to_wstring(int(hold(level.x) * 100)) + L"%", 27, -.03f);
        ComPtr<IDWriteTypography> even;
        write->CreateTypography(&even); even->AddFontFeature({ DWRITE_FONT_FEATURE_TAG_TABULAR_FIGURES, 1 }); t->SetTypography(even.Get(), { 0, 8 });
        digits.to = width(t.Get()) / 2; if (digits.x <= 0 || number.x < .01f) digits.jump(digits.to);
        const D2D1_POINT_2F at_ { X - digits.x + .4f, MID + 9.6f - base(t.Get()) };
        paint(ink, hold(number.x)); g->DrawTextLayout(at_, t.Get(), brush.Get());
        paint(pastel); g->FillGeometry(full.Get(), brush.Get());
        ComPtr<ID2D1Layer> layer; g->CreateLayer(&layer);
        g->PushLayer(D2D1::LayerParameters(D2D1::InfiniteRect(), full.Get()), layer.Get());
        paint(onPastel, hold(number.x)); g->DrawTextLayout(at_, t.Get(), brush.Get());
        g->PopLayer();
    }
    void inside(float r, float X)
    {
        // ---- the name
        bool rest = true;
        for (const Column& c : cols) if (c.v.x > .001f || c.seen.x < .999f) { rest = false; break; }
        g->SetTransform(px());
        if (rest) g->DrawBitmap(word.Get(), nullptr, 1, D2D1_INTERPOLATION_MODE_NEAREST_NEIGHBOR);
        else {
            const float mid = MID * s, t = clock * 9.5f;
            for (const Column& c : cols) {
                const float u = hold(c.v.x), center = (c.x + P / 2.f) / s, a = hold(c.seen.x) * soft((std::fabs(center - X) - r - 3) / 7);
                if (a < .003f) continue;
                const float bx = c.x + (P - S) / 2;
                if (u < SLIT) {
                    if (!c.ink && c.runs.empty() && u <= 0) { g->DrawBitmap(word.Get(), D2D1_RECT_F { c.x, 0, c.x + P, float(cardH) }, a, D2D1_INTERPOLATION_MODE_NEAREST_NEIGHBOR, D2D1_RECT_F { c.x, 0, c.x + P, float(cardH) }); continue; }
                    const float w = mix(float(P), float(S), soft(u / SLIT)), x = c.x + (P - w) / 2;
                    const D2D1_RECT_F at_ { x, 0, x + w, float(cardH) };
                    g->DrawBitmap(word.Get(), at_, a, D2D1_INTERPOLATION_MODE_LINEAR, at_);
                    continue;
                }
                paint(ink, a);
                const float e = soft((u - SLIT) / .52f), m = soft((u - SLIT) / .84f);
                const float sound = LOUD * s * c.loud * (.3f + .7f * wander(c.i, t)) * hold(c.amp.x), h = mix(c.ink ? mix(c.ink, c.near_, e) : 0, std::max(sound, float(S)), m);
                if (c.ink && e < .985f) {
                    for (size_t j = 0; j < c.runs.size(); ++j) {
                        const Run& q = c.runs[j];
                        // the pieces of a letter reach into each other, so they close up before they are there
                        const float top = mid - h / 2 + h * q.off / c.ink, low = top + h * (q.b - q.a) / c.ink, fast = soft((u - SLIT) / .34f);
                        const float y0 = j ? mix(q.a, top - h * .3f, fast) : mix(q.a, top, e), y1 = j + 1 < c.runs.size() ? mix(q.b, low + h * .3f, fast) : mix(q.b, low, e);
                        bar(bx, std::max(y0, mid - std::max(h, 2 * std::fabs(q.a - mid)) / 2), float(S), y1 - y0);
                    }
                } else if (h > .4f) bar(bx, mid - std::max(h, float(S)) / 2, float(S), h);
            }
        }
        // ---- the words, and the way out
        g->SetTransform(dip());
        if (line.x > .004f) { const auto t = text(said, 16, -.011f); paint(ink2, hold(line.x)); g->DrawTextLayout({ X0 + 5, 282 - base(t.Get()) }, t.Get(), brush.Get()); }
        if (legal.x > .004f) {
            const auto t = text(L"Free. A modified version of Audacity® by Mina Vian, not made or endorsed by the Audacity Team. GNU GPL 3.", 12, -.002f);
            paint(ink3, hold(legal.x)); g->DrawTextLayout({ X0 + 5, LEGAL - base(t.Get()) }, t.Get(), brush.Get());
        }
        if (pill.x > .004f && long_.x > 1) {
            const float a = hold(pill.x), l = X0 + 4, w = long_.x, h = 15, x = l + 13, y = PILL - 5.5f;
            lift(onPill.x, a); g->FillRoundedRectangle({ { l, PILL - h, l + w, PILL + h }, h, h }, brush.Get());
            if (!sheet) {
                factory->CreatePathGeometry(&sheet);
                ComPtr<ID2D1GeometrySink> k; sheet->Open(&k);
                const auto corner = [&](float px_, float py_, float ex, float ey) { k->AddQuadraticBezier({ { px_, py_ }, { ex, ey } }); };
                k->BeginFigure({ 0, 2 }, D2D1_FIGURE_BEGIN_HOLLOW); corner(0, 0, 2, 0); k->AddLine({ 4.6f, 0 }); corner(5.4f, 0, 5.9f, .6f); k->AddLine({ 7, 2 }); k->AddLine({ 12, 2 }); corner(14, 2, 14, 4);
                k->AddLine({ 14, 9 }); corner(14, 11, 12, 11); k->AddLine({ 2, 11 }); corner(0, 11, 0, 9); k->EndFigure(D2D1_FIGURE_END_CLOSED); k->Close();
            }
            g->SetTransform(D2D1::Matrix3x2F::Translation(x, y) * dip()); paint(ink2, a); g->DrawGeometry(sheet.Get(), brush.Get(), 1.3f, round_()); g->SetTransform(dip());
            const auto t = text(where, 13, -.004f);
            paint({ mix(ink2.r, ink.r, onPill.x), mix(ink2.g, ink.g, onPill.x), mix(ink2.b, ink.b, onPill.x) }, a * hold(path.x)); g->DrawTextLayout({ l + 34, PILL + 4.7f - base(t.Get()) }, t.Get(), brush.Get());
        }
        if (shut.x > .004f) {
            const float q = 5, x = W - 38, y = 38, a = hold(shut.x);
            lift(onX.x, a);
            g->FillEllipse({ { x, y }, 17, 17 }, brush.Get());
            paint(ink, a); g->DrawLine({ x - q, y - q }, { x + q, y + q }, brush.Get(), 1.6f, round_()); g->DrawLine({ x + q, y - q }, { x - q, y + q }, brush.Get(), 1.6f, round_());
        }
    }

    // ---- the window
    bool onDisc(POINT p) const { const float x = (p.x - edge) / s - CX, y = (p.y - edge) / s - MID; return x * x + y * y < R * R; }
    bool onShut(POINT p) const { const float x = (p.x - edge) / s - W + 38, y = (p.y - edge) / s - 38; return x * x + y * y < 20 * 20; }
    bool onFolder(POINT p) const { const float x = (p.x - edge) / s - X0 - 4, y = (p.y - edge) / s - PILL; return !update && (state == READY || state == FAILED) && x > 0 && x < long_.x && std::fabs(y) < 17; }
    LRESULT got(UINT m, WPARAM w, LPARAM l)
    {
        switch (m) {
        case WM_MOUSEMOVE: {
            const POINT p { GET_X_LPARAM(l), GET_Y_LPARAM(l) };
            if (drag) { POINT c; GetCursorPos(&c); SetWindowPos(hwnd, nullptr, c.x - from.x, c.y - from.y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE); return 0; }
            over = onDisc(p); overShut = onShut(p) && stops(); overPill = onFolder(p);
            TRACKMOUSEEVENT e { sizeof e, TME_LEAVE, hwnd, 0 }; TrackMouseEvent(&e);
            return 0;
        }
        case WM_MOUSELEAVE: over = overShut = overPill = false; return 0;
        case WM_LBUTTONDOWN: {
            const POINT p { GET_X_LPARAM(l), GET_Y_LPARAM(l) };
            SetCapture(hwnd); down = onDisc(p); downShut = onShut(p) && stops(); downPill = onFolder(p); drag = !(down && state != RUNNING) && !downShut && !downPill; from = p;
            return 0;
        }
        case WM_LBUTTONUP: {
            const POINT p { GET_X_LPARAM(l), GET_Y_LPARAM(l) };
            const bool a = down && onDisc(p) && !drag, b = downShut && onShut(p), f = downPill && onFolder(p);
            down = downShut = downPill = drag = false; ReleaseCapture();
            if (a) press(); else if (b) go(CLOSING); else if (f) pick();
            return 0;
        }
        case WM_CAPTURECHANGED: down = downShut = downPill = drag = false; return 0;
        case WM_SETCURSOR: {
            POINT p; GetCursorPos(&p); ScreenToClient(hwnd, &p);
            SetCursor(LoadCursor(nullptr, (state != RUNNING && onDisc(p)) || (stops() && onShut(p)) || onFolder(p) ? IDC_HAND : IDC_ARROW));
            return TRUE;
        }
        case WM_SETFOCUS: if (key) SetFocus(key); return 0;
        case WM_COMMAND: if (LOWORD(w) == IDCANCEL) { if (stops()) go(CLOSING); } else if (HIWORD(w) == BN_CLICKED) { if (LOWORD(w) == 3) pick(); else press(); } return 0;
        case WM_CLOSE: if (stops()) go(CLOSING); return 0;
        case WM_QUERYENDSESSION: return state != RUNNING;
        case WM_DPICHANGED: { const RECT* r = reinterpret_cast<RECT*>(l); SetWindowPos(hwnd, nullptr, r->left, r->top, r->right - r->left, r->bottom - r->top, SWP_NOZORDER | SWP_NOACTIVATE); measure(LOWORD(w) / 96.f); return 0; }
        case WM_TIMER: if (!waits || !busy()) { KillTimer(hwnd, 1); if (waits) { waits = false; press(); } } else if (now && clock > 6) press(); return 0;
        case WM_ERASEBKGND: return 1;
        case WM_PAINT: ValidateRect(hwnd, nullptr); return 0;
        case TOLD:
            if (int(l) < LOADING) told = std::max(told, hold(w / 1000.f));
            if (int(l) == LOADING) came = std::max(came, hold(w / 1000.f));
            if (int(l) != phase && int(l) == LOADING) tell(L"One more part from Microsoft, your Windows doesn’t have it.");
            if (int(l) != phase && int(l) == SETTING) tell(L"Setting it up, this can take a minute.");
            phase = std::max(phase, int(l));
            return 0;
        }
        return DefWindowProcW(hwnd, m, w, l);
    }
    static LRESULT CALLBACK proc(HWND h, UINT m, WPARAM w, LPARAM l)
    {
        if (m == WM_NCCREATE) SetWindowLongPtrW(h, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(reinterpret_cast<CREATESTRUCTW*>(l)->lpCreateParams));
        Screen* me = reinterpret_cast<Screen*>(GetWindowLongPtrW(h, GWLP_USERDATA));
        if (!me) return DefWindowProcW(h, m, w, l);
        if (!me->hwnd) me->hwnd = h;
        return me->got(m, w, l);
    }
    bool show()
    {
        const HINSTANCE me = reinterpret_cast<HINSTANCE>(&__ImageBase);
        WNDCLASSEXW c { sizeof c };
        c.lpfnWndProc = proc; c.hInstance = me; c.lpszClassName = L"MinaudacitySetup"; c.hCursor = LoadCursor(nullptr, IDC_ARROW);
        ExtractIconExW(setup.c_str(), 0, &c.hIcon, &c.hIconSm, 1);
        RegisterClassExW(&c);
        POINT p; GetCursorPos(&p);
        const HMONITOR on = MonitorFromPoint(p, MONITOR_DEFAULTTOPRIMARY);
        MONITORINFO info { sizeof info }; GetMonitorInfoW(on, &info);
        const RECT& a = info.rcWork;
        hwnd = CreateWindowExW(WS_EX_NOREDIRECTIONBITMAP | WS_EX_APPWINDOW, c.lpszClassName, L"Minaudacity", WS_POPUP | WS_SYSMENU | WS_MINIMIZEBOX | WS_CLIPCHILDREN, a.left + 10, a.top + 10, 10, 10, nullptr, nullptr, me, this);
        if (!hwnd) return false;
        const float scale = GetDpiForWindow(hwnd) / 96.f;
        const int w = int(std::round(W * scale)) + 2 * int(std::ceil(EDGE * scale)), h = int(std::round(H * scale)) + 2 * int(std::ceil(EDGE * scale));
        SetWindowPos(hwnd, nullptr, (a.left + a.right - w) / 2, (a.top + a.bottom - h) / 2, w, h, SWP_NOZORDER);
        if (!measure(scale)) return false;
        // real buttons nobody sees, for the keyboard and for whoever has the screen read to them
        key = CreateWindowExW(0, L"BUTTON", L"", WS_CHILD | WS_VISIBLE | WS_TABSTOP | BS_DEFPUSHBUTTON, int((EDGE + CX) * scale), int((EDGE + MID) * scale), 1, 1, hwnd, reinterpret_cast<HMENU>(IDOK), me, nullptr);
        if (!update) folder = CreateWindowExW(0, L"BUTTON", (L"Folder, " + app).c_str(), WS_CHILD | WS_VISIBLE | WS_TABSTOP, int((EDGE + X0 + 20) * scale), int((EDGE + PILL) * scale), 1, 1, hwnd, reinterpret_cast<HMENU>(3), me, nullptr);
        return true;
    }
    int loop()
    {
        draw(); chain->Present(1, 0);
        ShowWindow(hwnd, SW_SHOW); SetForegroundWindow(hwnd); SetFocus(key);
        LARGE_INTEGER f, a, b; QueryPerformanceFrequency(&f); QueryPerformanceCounter(&a);
        bool moves = true;
        while (!quit) {
            MSG m;
            bool any = false;
            while (PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE)) { any = true; if (m.message == WM_QUIT) quit = true; if (!IsDialogMessageW(hwnd, &m)) { TranslateMessage(&m); DispatchMessageW(&m); } }
            if (!moves && !any) { WaitMessage(); QueryPerformanceCounter(&a); continue; }
            QueryPerformanceCounter(&b);
            const float dt = std::min(.034f, float(b.QuadPart - a.QuadPart) / f.QuadPart);
            a = b;
            moves = step(dt);
            draw();
            if (gaps) gaps->push_back(dt);
            // waits for the screen, however often that one shows a picture
            if (FAILED(chain->Present(1, 0))) return 1;
        }
        DestroyWindow(hwnd);
        return 0;
    }
    std::vector<float>* gaps = nullptr;
};

struct Ask { const wchar_t *setup, *app; int update, out; };
DWORD WINAPI run(void* p)
{
    Ask& ask = *static_cast<Ask*>(p);
    SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    {
        auto it = std::make_unique<Screen>();
        it->setup = ask.setup; it->app = ask.app; it->update = ask.update != 0; it->now = ask.update == 2;
        // only when they are off in the app, windows' own switch doesn't count
        wchar_t ini[MAX_PATH] = L"", off[8] = L"";
        ExpandEnvironmentStringsW(L"%APPDATA%\\Minaudacity\\Minaudacity.ini", ini, MAX_PATH);
        GetPrivateProfileStringW(L"ui", L"application\\reducedMotion", L"", off, 8, ini); it->still = !wcscmp(off, L"true");
        it->colors();
        ask.out = it->open() && it->show() ? 0 : 1;
        if (!ask.out) { it->place_(it->app); it->tell(L"Record, cut and export sound."); it->said = it->want; ask.out = it->loop(); }
        else if (it->hwnd) DestroyWindow(it->hwnd);
    }
    CoUninitialize();
    return 0;
}
}

// 0 when it was shown and is closed again, anything else means the plain wizard has to do it
extern "C" __declspec(dllexport) int __stdcall ShowScreen(const wchar_t* setup, const wchar_t* app, int update)
{
#ifdef _M_IX86
#pragma comment(linker, "/EXPORT:ShowScreen=_ShowScreen@12")
#endif
    Ask ask { setup, app, update, 1 };
    const HANDLE t = CreateThread(nullptr, 0, run, &ask, 0, nullptr);
    if (!t) return 1;
    while (MsgWaitForMultipleObjects(1, &t, FALSE, INFINITE, QS_ALLINPUT) != WAIT_OBJECT_0) { MSG m; while (PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE)) { TranslateMessage(&m); DispatchMessageW(&m); } }
    CloseHandle(t);
    return ask.out;
}

// 1 when the file is signed by microsoft and nobody changed it
extern "C" __declspec(dllexport) int __stdcall IsMicrosofts(const wchar_t* file)
{
#ifdef _M_IX86
#pragma comment(linker, "/EXPORT:IsMicrosofts=_IsMicrosofts@4")
#endif
    WINTRUST_FILE_INFO info { sizeof info, file };
    WINTRUST_DATA data { sizeof data };
    data.dwUIChoice = WTD_UI_NONE; data.fdwRevocationChecks = WTD_REVOKE_NONE; data.dwUnionChoice = WTD_CHOICE_FILE; data.pFile = &info; data.dwStateAction = WTD_STATEACTION_VERIFY;
    GUID how = WINTRUST_ACTION_GENERIC_VERIFY_V2;
    bool ok = WinVerifyTrust(nullptr, &how, &data) == ERROR_SUCCESS;
    if (ok) {
        wchar_t name[200] = L"";
        CRYPT_PROVIDER_DATA* const p = WTHelperProvDataFromStateData(data.hWVTStateData);
        CRYPT_PROVIDER_SGNR* const by = p ? WTHelperGetProvSignerFromChain(p, 0, FALSE, 0) : nullptr;
        CRYPT_PROVIDER_CERT* const cert = by ? WTHelperGetProvCertFromChain(by, 0) : nullptr;
        if (cert) CertGetNameStringW(cert->pCert, CERT_NAME_ATTR_TYPE, 0, const_cast<char*>(szOID_ORGANIZATION_NAME), name, 200);
        ok = !wcscmp(name, L"Microsoft Corporation");
    }
    data.dwStateAction = WTD_STATEACTION_CLOSE;
    WinVerifyTrust(nullptr, &how, &data);
    return ok;
}
