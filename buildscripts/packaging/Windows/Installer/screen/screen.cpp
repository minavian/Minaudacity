// what the installer shows instead of the usual wizard. a record button opens into a window, sound runs out of it and becomes the
// name. pressed, the name is sound again, and the button records it back letter by letter, that's how far the install is.
// a windows w/o webview2 gets it downloaded, the button is a glass then and the sound rains into it until it's full.
// the setup itself is still inno setup, started a second time w/o a window, see Minaudacity.iss
// started by the app itself (/now) nobody has to press anything, it updates, opens the app again and is gone. then it comes up right over
// the app's window, as big and w/ the button in the same place, and shrinks from there. in the end it grows into the window of the new
// one, so it's one window all the way, see handover.h
// started by hand while the app is open it asks here what isn't saved yet, and the app goes by itself
// deleting it is the same window the other way round. the button eats the name from right to left, turns around and leaves "Bye" and a sad face behind.
// there's a trash can on it instead of a word, and its lid opens when somebody points at it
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
#include "../../../../../src/appshell/handover.h"

using Microsoft::WRL::ComPtr;
extern "C" IMAGE_DOS_HEADER __ImageBase;

namespace {
constexpr float W = 760, H = 412, EDGE = 48;            // the window, and the room around it for its shadow
constexpr float X0 = 52, MID = 184, SIZE = 104;         // the name
constexpr float CX = 628, R = 76, SMALL = 17;           // the button, and how small it gets while it records
constexpr float PILL = 324, LEGAL = 374, DOWN = 368;     // the folder, the small print, and the switch when there is a question over it
constexpr float LOUD = 132, TAIL = 96;                  // how high the sound goes, and how long it takes behind the button until it's a letter
constexpr float SLIT = .16f;                            // up to here a stroke is still the letter, only the gaps open
constexpr UINT TOLD = WM_APP + 1;                       // the setup says how far it is
constexpr UINT TAKES = WM_APP + 2;                      // the app or the first window of the new one said where it is
constexpr UINT GONE = WM_APP + 3;                       // the uninstaller is done, 0 when it didn't work
constexpr float LEFT = X0 - 14, MOUTHFUL = 118;         // where the button turns around when it deletes, and from how far away it pulls the sound in
constexpr float FULL = 1.12f;                           // the glass, a bit over the edge
constexpr float ROOM = 76, ROUND = 36;                  // the app's window, its shadow and corners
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

// what the app is set to, light when it's new, windows itself may be something else
std::wstring setting(const wchar_t* group, const wchar_t* name)
{
    wchar_t ini[MAX_PATH] = L"", value[128] = L"";
    ExpandEnvironmentStringsW(L"%APPDATA%\\Minaudacity\\Minaudacity.ini", ini, MAX_PATH);
    GetPrivateProfileStringW(group, name, L"", value, 128, ini);
    return value;
}
// "#fcfcfc #161616 #ffa9c6", the ground, the ink and the colour of the button as they are on its page, see startwindow.h
std::string looks()
{
    wchar_t file[MAX_PATH] = L"";
    ExpandEnvironmentStringsW(L"%LOCALAPPDATA%\\Minaudacity\\Minaudacity\\start.dat", file, MAX_PATH);
    char out[24] = "";
    DWORD n = 0;
    const HANDLE f = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING, 0, nullptr);
    if (f == INVALID_HANDLE_VALUE) return {};
    ReadFile(f, out, 23, &n, nullptr); CloseHandle(f);
    return n == 23 && out[0] == '#' && out[8] == '#' && out[16] == '#' ? out : "";
}

// ---- the app that is open, told and asked things, see handover.h
LRESULT ask(HWND w, WPARAM what, LPARAM l = 0, UINT time = 400)
{
    DWORD_PTR out = 0;
    return w && SendMessageTimeoutW(w, handover::message(), what, l, SMTO_ABORTIFHUNG, time, &out) ? LRESULT(out) : 0;
}
bool wish(HWND w, HWND me, DWORD keep, const std::wstring& path)
{
    handover::Wish wants {};
    if (path.size() >= ARRAYSIZE(wants.path)) return false;
    wants.keep = keep; wcscpy_s(wants.path, path.c_str());
    COPYDATASTRUCT data { handover::WISH, sizeof wants, &wants };
    DWORD_PTR out = 0;
    return SendMessageTimeoutW(w, WM_COPYDATA, WPARAM(me), LPARAM(&data), SMTO_ABORTIFHUNG, 2000, &out) && out;
}
// its windows, one at a time, the next one comes when this one is closed
HWND appWindow(const std::wstring& exe, HWND but)
{
    struct Look { const std::wstring& exe; HWND but, found; } look { exe, but, nullptr };
    EnumWindows([](HWND w, LPARAM l) -> BOOL {
        Look& look = *reinterpret_cast<Look*>(l);
        wchar_t kind[8] = L"", path[1024] = L"";
        if (w == look.but || !IsWindowVisible(w) || GetWindow(w, GW_OWNER) || (GetWindowLongW(w, GWL_EXSTYLE) & WS_EX_TOOLWINDOW) || !GetClassNameW(w, kind, 3) || wcscmp(kind, L"Qt")) return TRUE;
        DWORD id = 0, n = ARRAYSIZE(path); GetWindowThreadProcessId(w, &id);
        const HANDLE p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, id);
        if (!p) return TRUE;
        if (QueryFullProcessImageNameW(p, 0, path, &n) && !_wcsicmp(path, look.exe.c_str())) look.found = w;
        CloseHandle(p);
        return !look.found;
    }, reinterpret_cast<LPARAM>(&look));
    return look.found;
}

// a recording that never got a name, it lies w/ the settings. the one that is open in the app right now gets asked about anyway
bool unnamed()
{
    wchar_t in[MAX_PATH] = L"";
    ExpandEnvironmentStringsW(L"%LOCALAPPDATA%\\Minaudacity\\Minaudacity\\SessionData\\", in, MAX_PATH);
    WIN32_FIND_DATAW d;
    const HANDLE h = FindFirstFileW((std::wstring(in) + L"*.aup4unsaved").c_str(), &d);
    if (h == INVALID_HANDLE_VALUE) return false;
    bool any = false;
    do {
        const HANDLE f = CreateFileW((std::wstring(in) + d.cFileName).c_str(), GENERIC_READ, 0, nullptr, OPEN_EXISTING, 0, nullptr);
        if (f != INVALID_HANDLE_VALUE) { any = true; CloseHandle(f); }
    } while (!any && FindNextFileW(h, &d));
    FindClose(h);
    return any;
}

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

// opening is while the new app starts, growing till it's as big as that one, under it is done and only waits till the app has the front
enum State { READY, RUNNING, DONE, FAILED, OPENING, GROWING, UNDER, CLOSING };

struct Screen {
    std::wstring setup, app, title = L"Minaudacity";
    // deleting it, and whether the settings stay
    bool bye = false, keeps = true, unsaved = false, deletes = false;
    HANDLE word_ = nullptr;
    bool* all = nullptr;
    bool update = false, now = false, dark = true, still = false, film = false, shown = false, over = false, overShut = false, down = false, downShut = false, drag = false, quit = false;
    // hidden till the app says where it is. wants is when somebody pressed, sent when the app knows that it should go
    bool hidden = false, wants = false, asks = false, sent = false, covers = false, tells = false, pale = false, gone = false;
    int overPill = 0, downPill = 0;
    LRESULT how = 0;
    HWND hwnd = nullptr, key = nullptr, folder = nullptr, no = nullptr, later = nullptr;
    HWND from = nullptr, open_ = nullptr, next = nullptr;
    handover::Place taken {};
    HANDLE process = nullptr;
    State state = READY;
    float s = 1, clock = 0, since = 0, told = 0, came = 0, poured = 0, first = -1, begun = -1, lost = -1, knocked = -1, sentAt = 0, shownAt = 0, opensAt = 0;
    bool ended_ = false, glass = false;
    int phase = FILES, P = 4, S = 2, cardW = 0, cardH = 0;
    // the window is as big as the app's, ox and oy are where the card is in it
    int ox = 0, oy = 0, wideW = 0, wideH = 0;
    // the app's window seen from the card, and its button
    D2D1_RECT_F appAt { 0, 0, W, H };
    float appRound = ROUND, bx = CX, by = MID, br = 0;
    POINT held {};
    float wide = 480;

    ComPtr<ID3D11Device> d3d;
    ComPtr<ID2D1Factory1> factory;
    ComPtr<ID2D1Device> device;
    ComPtr<ID2D1DeviceContext> g;
    ComPtr<IDXGISwapChain1> chain;
    ComPtr<IDCompositionDevice> comp;
    ComPtr<IDCompositionTarget> target;
    ComPtr<IDCompositionVisual> visual;
    ComPtr<IDCompositionEffectGroup> veil;
    ComPtr<ITaskbarList> tabs;
    ComPtr<ID2D1Bitmap1> back, word, plate, read;
    ComPtr<IDWriteFactory5> write;
    ComPtr<IDWriteFontCollection1> fonts;
    ComPtr<ID2D1SolidColorBrush> brush;
    ComPtr<ID2D1Effect> shade;

    std::vector<Column> cols;
    Spring card { 0, 0, 8.5f }, disc { 0, 0, 15 }, place { CX, CX, 7 }, far_ { 0, 0, 3.2f }, label { 0, 0, 14 }, shut { 0, 0, 14 }, hover { 0, 0, 16 }, line { 0, 0, 14 }, legal { 0, 0, 9 };
    Spring pill { 0, 0, 9 }, path { 0, 0, 16 }, long_ { 0, 0, 11 }, onPill { 0, 0, 16 }, onX { 0, 0, 16 };
    // as big as the app 1, the button in the app's place 1, how much of it is seen, and the two answers next to the button
    Spring grow { 0, 0, 9 }, fly { 0, 0, 9 }, seen { 1, 1, 22 }, choice { 0, 0, 9 }, onNo { 0, 0, 16 }, onLater { 0, 0, 16 };
    // the switch when it deletes, where it sits, and how far the lid of the trash is open and how fast it goes, that one bounces
    Spring kept { 1, 1, 15 }, sits { PILL, PILL, 10 };
    float lid = 0, lidV = 0;
    Spring level { FULL, FULL, 5 }, rain { 0, 0, 7 }, number { 0, 0, 12 }, inner { 0, 0, 9 }, digits { 0, 0, 12 };
    std::wstring said, want, says_, where, whereTo;

    struct Color { float r, g, b; };
    static Color hex(unsigned c) { return { (c >> 16 & 255) / 255.f, (c >> 8 & 255) / 255.f, (c & 255) / 255.f }; }
    Color ground, ink, ink2, ink3, ball, pastel = hex(0xffa9c6), onPastel = hex(0x161616);
    void paint(Color c, float a = 1) { brush->SetColor(D2D1::ColorF(c.r, c.g, c.b, a)); }

    // ---- what it's made with
    void colors()
    {
        const std::string own = looks();
        const auto part = [&](size_t i) { return hex(std::stoul(own.substr(i * 8 + 1, 6), nullptr, 16)); };
        if (!film) { const std::wstring theme = setting(L"ui", L"application\\currentThemeCode"); dark = theme.find(L"dark") != std::wstring::npos || theme.find(L"black") != std::wstring::npos; }
        ground = hex(dark ? 0x121211 : 0xfcfcfc); ink = hex(dark ? 0xf4f4f4 : 0x161616);
        if (!own.empty() && !film) { pastel = part(2); if ((part(0).g < .5f) == dark && (part(0).b > .92f || dark)) { ground = part(0); ink = part(1); } }
        ink2 = hex(dark ? 0xaaaaaa : 0x575757); ink3 = hex(dark ? 0x848484 : 0x6b6b6b);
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

    D2D1_MATRIX_3X2_F px() const { return D2D1::Matrix3x2F::Translation(float(ox), float(oy)); }
    D2D1_MATRIX_3X2_F dip() const { return D2D1::Matrix3x2F::Scale(s, s) * D2D1::Matrix3x2F::Translation(float(ox), float(oy)); }

    // ---- what it draws on, as big as the window
    bool surface()
    {
        const auto kind = D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED);
        back.Reset(); plate.Reset(); g->SetTarget(nullptr);
        if (film) return SUCCEEDED(g->CreateBitmap({ UINT32(wideW), UINT32(wideH) }, nullptr, 0, D2D1::BitmapProperties1(D2D1_BITMAP_OPTIONS_TARGET, kind), &back));
        if (!chain) {
            ComPtr<IDXGIDevice> dxgi; ComPtr<IDXGIAdapter> adapter; ComPtr<IDXGIFactory2> maker;
            d3d.As(&dxgi); dxgi->GetAdapter(&adapter); adapter->GetParent(IID_PPV_ARGS(&maker));
            DXGI_SWAP_CHAIN_DESC1 desc {};
            desc.Width = wideW; desc.Height = wideH; desc.Format = DXGI_FORMAT_B8G8R8A8_UNORM; desc.SampleDesc.Count = 1;
            desc.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT; desc.BufferCount = 2; desc.SwapEffect = DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL; desc.AlphaMode = DXGI_ALPHA_MODE_PREMULTIPLIED;
            if (FAILED(maker->CreateSwapChainForComposition(d3d.Get(), &desc, nullptr, &chain))) return false;
            if (FAILED(DCompositionCreateDevice(dxgi.Get(), IID_PPV_ARGS(&comp))) || FAILED(comp->CreateTargetForHwnd(hwnd, TRUE, &target)) || FAILED(comp->CreateVisual(&visual)) || FAILED(comp->CreateEffectGroup(&veil))) return false;
            visual->SetContent(chain.Get()); visual->SetEffect(veil.Get()); target->SetRoot(visual.Get()); comp->Commit();
        } else if (FAILED(chain->ResizeBuffers(0, wideW, wideH, DXGI_FORMAT_UNKNOWN, 0))) return false;
        ComPtr<IDXGISurface> to;
        return SUCCEEDED(chain->GetBuffer(0, IID_PPV_ARGS(&to))) && SUCCEEDED(g->CreateBitmapFromDxgiSurface(to.Get(), D2D1::BitmapProperties1(D2D1_BITMAP_OPTIONS_TARGET | D2D1_BITMAP_OPTIONS_CANNOT_DRAW, kind), &back));
    }
    // all of it w/ its shadow, for the moment it comes over the app and the one it goes
    // up over everything once. w/o this it stays behind the app when windows doesn't give it the focus
    void front()
    {
        for (HWND h : { HWND_TOPMOST, HWND_NOTOPMOST }) SetWindowPos(hwnd, h, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
        ShowWindow(hwnd, SW_SHOW); SetForegroundWindow(hwnd); SetFocus(key);
    }
    // one icon in the taskbar, not one for the app and one for this
    void icon(bool on) { if (!tabs) CoCreateInstance(CLSID_TaskbarList, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&tabs)); if (tabs && SUCCEEDED(tabs->HrInit())) on ? tabs->AddTab(hwnd) : tabs->DeleteTab(hwnd); }
    void see(float a) { if (veil) { veil->SetOpacity(hold(a)); comp->Commit(); } }

    // ---- where it is. in the middle of the app when there is one, and w/ enough room around it for the app's whole window
    static RECT grown(RECT r, int by_) { InflateRect(&r, by_, by_); return r; }
    static RECT within(const RECT& room, POINT middle, tagSIZE size)
    {
        const LONG x = std::max(room.left, std::min(middle.x - size.cx / 2, room.right - size.cx)), y = std::max(room.top, std::min(middle.y - size.cy / 2, room.bottom - size.cy));
        return { x, y, x + size.cx, y + size.cy };
    }
    bool arrange(POINT middle, UINT dpi, const RECT* of = nullptr)
    {
        MONITORINFO info { sizeof info }; GetMonitorInfoW(MonitorFromPoint(middle, MONITOR_DEFAULTTONEAREST), &info);
        const float scale = dpi / 96.f;
        const RECT own = within(info.rcWork, middle, { LONG(std::round(W * scale)), LONG(std::round(H * scale)) });
        const RECT usual = within(info.rcWork, { (own.left + own.right) / 2, (own.top + own.bottom) / 2 }, handover::usualSize(dpi, info.rcWork));
        RECT all = grown(own, int(std::ceil(EDGE * scale))), more = grown(usual, int(std::ceil(ROOM * scale)));
        UnionRect(&all, &all, &more);
        if (of) { more = grown(*of, int(std::ceil(ROOM * scale))); UnionRect(&all, &all, &more); }
        ox = own.left - all.left; oy = own.top - all.top; wideW = all.right - all.left; wideH = all.bottom - all.top;
        SetWindowPos(hwnd, nullptr, all.left, all.top, wideW, wideH, SWP_NOZORDER | SWP_NOACTIVATE);
        if (!measure(scale)) return false;
        edges();
        const auto put = [&](HWND h, float x, float y) { if (h) SetWindowPos(h, nullptr, ox + int(x * s), oy + int(y * s), 1, 1, SWP_NOZORDER | SWP_NOACTIVATE); };
        put(key, CX, MID); put(folder, X0 + 20, PILL); put(no, X0 + 20, PILL); put(later, X0 + 130, PILL);
        return true;
    }
    // there has to be room for this too, it can be somewhere else after somebody pulled the window away
    bool reach(const RECT& need)
    {
        RECT is, all; GetWindowRect(hwnd, &is); UnionRect(&all, &is, &need);
        if (EqualRect(&all, &is)) return true;
        ox += is.left - all.left; oy += is.top - all.top; wideW = all.right - all.left; wideH = all.bottom - all.top;
        if (!surface()) return false;
        draw(); chain->Present(0, 0);
        SetWindowPos(hwnd, nullptr, all.left, all.top, wideW, wideH, SWP_NOZORDER | SWP_NOACTIVATE);
        return true;
    }
    // everything around the card lets the mouse through
    void edges()
    {
        const bool big = grow.x > 0 || grow.to > 0;
        const int e = int(std::ceil(EDGE * s));
        SetWindowRgn(hwnd, big ? nullptr : CreateRectRgn(ox - e, oy - e, ox + cardW + e, oy + cardH + e), FALSE);
        roomy = big;
    }
    bool roomy = false;
    // the app's window, seen from the card
    void at(const handover::Place& p)
    {
        RECT me; GetWindowRect(hwnd, &me);
        const float x = float(me.left + ox), y = float(me.top + oy);
        appAt = { (p.left - x) / s, (p.top - y) / s, (p.right - x) / s, (p.bottom - y) / s };
    }

    // ---- the name is drawn once and then read, column by column, where there is ink
    bool measure(float scale)
    {
        s = scale; cardW = int(std::round(W * s)); cardH = int(std::round(H * s));
        if (film && !wideW) { ox = oy = int(std::ceil(EDGE * s)); wideW = cardW + 2 * ox; wideH = cardH + 2 * oy; }
        P = std::max(4, int(std::round(SIZE * s / 28))); S = P - 2 * std::max(1, int(std::round(P * .17f)));
        return surface() && spell();
    }
    // another word is a new one, it comes out of nothing. the same word again keeps what it was doing
    bool spell(bool fresh = false)
    {
        const auto kind = D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED);
        const D2D1_SIZE_U size { UINT32(cardW), UINT32(cardH) };
        ComPtr<ID2D1Bitmap1> copy;
        word.Reset();
        if (FAILED(g->CreateBitmap(size, nullptr, 0, D2D1::BitmapProperties1(D2D1_BITMAP_OPTIONS_TARGET, kind), &word))) return false;
        if (FAILED(g->CreateBitmap(size, nullptr, 0, D2D1::BitmapProperties1(D2D1_BITMAP_OPTIONS_CPU_READ | D2D1_BITMAP_OPTIONS_CANNOT_DRAW, kind), &copy))) return false;
        const auto name = text(title, SIZE, -.055f, true);
        wide = width(name.Get()) + .055f * SIZE;
        g->SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);
        g->SetTarget(word.Get()); g->BeginDraw(); g->Clear(D2D1::ColorF(0, 0)); g->SetTransform(D2D1::Matrix3x2F::Scale(s, s));
        paint(ink); g->DrawTextLayout({ X0, MID + SIZE * .727f / 2 - base(name.Get()) }, name.Get(), brush.Get());
        if (title == L"Bye") sigh(X0 + wide, MID + SIZE * .727f / 2);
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
            if (!old.empty() && !fresh) { const Column& o = old[std::min(old.size() - 1, n * old.size() / std::max<size_t>(1, size_t((CX - X0) * s / P)))]; c.v = o.v; c.amp = o.amp; c.seen = o.seen; }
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
    bool stops() const { return state <= FAILED && (state != RUNNING || (glass && phase == LOADING)); }
    bool leaves() const { return state >= GROWING; }
    // from the app, everything is decided there and it goes on in a moment
    bool comes_() const { return from && state == READY && !asks; }
    std::wstring greeting() const
    {
        if (bye) return keeps ? L"Delete it from this PC?" : unsaved ? L"Your settings and unsaved recordings go too, for good." : L"Your settings go too, for good.";
        return from ? L"Updating" : L"Record, cut and export sound.";
    }
    bool questions() const { return asks && (state == READY || state == FAILED); }
    std::wstring button() const { return bye && (state == DONE || (state == FAILED && deletes)) ? L"Close" : bye && state != FAILED && !questions() ? L"Delete" : state == DONE || state == OPENING ? L"Open" : questions() ? L"Save" : state == FAILED ? L"Again" : update ? L"Update" : L"Install"; }
    void tell(const std::wstring& t) { want = t; if (key) SetWindowTextW(key, (button() + L" Minaudacity. " + t).c_str()); }
    bool busy() const
    {
        const HANDLE f = CreateFileW((app + L"\\bin\\Minaudacity4.exe").c_str(), GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, 0, nullptr);
        if (f != INVALID_HANDLE_VALUE) { CloseHandle(f); return false; }
        return GetLastError() == ERROR_SHARING_VIOLATION;
    }
    void go(State to) { state = to; since = clock; }
    void place_(const std::wstring& f)
    {
        app = f;
        if (bye) { whereTo = unsaved ? L"Keep my settings and unsaved recordings" : L"Keep my settings"; if (folder) SetWindowTextW(folder, (whereTo + (keeps ? L", on" : L", off")).c_str()); return; }
        whereTo = brief(f); if (folder) SetWindowTextW(folder, (L"Folder, " + f).c_str());
    }
    void flip() { if (state != READY) return; keeps = !keeps; place_(app); if (!asks) tell(greeting()); }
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
    // ---- the app that is still open. a new one says what isn't saved there, so it's asked here and nobody has to go there.
    // one that doesn't know that yet, or has something open itself, comes to the front and asks by itself
    std::wstring doing() const { return bye ? L"deleting?" : L"updating?"; }
    static float tick() { static const ULONGLONG t0 = GetTickCount64(); return (GetTickCount64() - t0) / 1000.f; }
    void watch()
    {
        if (film || !(update || bye) || hidden || covers || process || deletes || ended_ || (state != READY && state != RUNNING && state != FAILED)) return;
        const HWND w = appWindow(app + L"\\bin\\Minaudacity4.exe", from);
        if (w != open_ || (sent && tick() - sentAt > 12)) { open_ = w; sent = false; how = 0; knocked = -1; }
        const LRESULT was = how;
        if (open_ && !sent) how = ask(open_, handover::ASKS);
        const bool talks = open_ && !sent && (how & handover::KNOWS) && !(how & handover::BUSY), q = talks && (how & handover::UNSAVED);
        if (q != asks || (q && (was ^ how) & handover::RECORDS)) {
            asks = q;
            if (asks) tell((how & handover::RECORDS ? L"It’s still recording. Stop and save before " : L"Save before ") + doing());
            else if (!sent) tell(greeting());
            for (HWND h : { no, later }) ShowWindow(h, asks ? SW_SHOWNA : SW_HIDE);
        }
        if (!wants) return;
        if (asks) { if (state == RUNNING) go(READY); return; }
        if (open_ && !sent) {
            // up to beta 0.12 it starts this and closes as soon as it sees the window
            if (now && !from && !talks && knocked < 0 && tick() - shownAt < 4) return;
            if (talks && wish(open_, hwnd, handover::NOTHING_TO_KEEP, L"")) { sent = true; sentAt = tick(); }
            else if (knocked < 0) {
                knocked = tick();
                if (IsIconic(open_)) ShowWindow(open_, SW_RESTORE);
                SetForegroundWindow(open_); PostMessageW(open_, WM_CLOSE, 0, 0);
            } else if (tick() - knocked > 1.5f) tell(L"Minaudacity asks what to keep. This goes on after that.");
            if (!sent) return;
        }
        if (state != RUNNING) {
            if (from && clock < 1.6f) { if (!busy()) begin(); return; }
            if (knocked >= 0) SetForegroundWindow(hwnd);
            run();
        }
        if (state == RUNNING && !process && !deletes && !busy()) begin();
    }
    // one that has no name yet gets it here
    bool named(std::wstring& path)
    {
        ComPtr<IFileSaveDialog> ask_;
        if (FAILED(CoCreateInstance(CLSID_FileSaveDialog, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&ask_)))) return false;
        const COMDLG_FILTERSPEC kind { L"Audacity 4 files", L"*.aup4" };
        ask_->SetFileTypes(1, &kind); ask_->SetDefaultExtension(L"aup4"); ask_->SetFileName(L"Untitled"); ask_->SetTitle(L"Save the project");
        DWORD o = 0; ask_->GetOptions(&o); ask_->SetOptions(o | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST | FOS_OVERWRITEPROMPT);
        ComPtr<IShellItem> got_;
        PWSTR name = nullptr;
        if (FAILED(ask_->Show(hwnd)) || FAILED(ask_->GetResult(&got_)) || FAILED(got_->GetDisplayName(SIGDN_FILESYSPATH, &name))) return false;
        path = name; CoTaskMemFree(name);
        return true;
    }
    void answer(bool save)
    {
        if (!questions() || clock < .5f) return;
        std::wstring path;
        if (save && (how & handover::NAMELESS) && !named(path)) return;
        if (!open_ || !wish(open_, hwnd, save ? handover::SAVE : handover::FORGET, path)) return watch();
        asks = false; sent = wants = true; now = !bye; sentAt = tick();
        for (HWND h : { no, later }) ShowWindow(h, SW_HIDE);
        run();
    }
    void stays() { sent = wants = false; asks = true; go(READY); tell(L"That didn’t get saved, so nothing was changed. Save before " + doing()); for (HWND h : { no, later }) ShowWindow(h, SW_SHOWNA); }

    // the button starts to record, the setup itself starts once the app is gone
    void run()
    {
        if (!process && !ended_) { told = came = 0; phase = FILES; glass = false; first = begun = -1; }
        far_.jump(0);
        go(RUNNING);
        tell(bye ? L"Deleting" : update ? L"Updating" : L"Installing");
    }
    void begin()
    {
        told = came = 0; phase = FILES; ended_ = glass = false; first = -1; begun = clock;
        if (film) return;
        // this is the uninstaller already, it waits for the word and does it behind this window
        if (bye) { ended_ = false; deletes = true; if (all) *all = !keeps; SetEvent(word_); return; }
        std::wstring line = L"\"" + setup + L"\" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /DIR=\"" + app + L"\" /screen=" + std::to_wstring(reinterpret_cast<UINT_PTR>(hwnd));
        STARTUPINFOW si { sizeof si };
        PROCESS_INFORMATION pi {};
        if (!CreateProcessW(setup.c_str(), line.data(), nullptr, nullptr, FALSE, 0, nullptr, nullptr, &si, &pi)) { wants = false; go(FAILED); return tell(L"That didn’t start. Nothing was changed."); }
        CloseHandle(pi.hThread);
        process = pi.hProcess;
    }
    void press()
    {
        if (bye ? state == DONE || (state == FAILED && deletes) : state == DONE) return bye ? go(CLOSING) : launch();
        // nobody should delete it w/ the return key they still had down
        if ((state != READY && state != FAILED) || clock < (bye ? 1.1f : .5f)) return;
        if (asks) return answer(true);
        if (film || !(update || bye)) { run(); return begin(); }
        // the app was open, so it opens again by itself
        wants = true;
        if (!bye) now = now || appWindow(app + L"\\bin\\Minaudacity4.exe", from);
        watch();
    }

    // ---- the new app. it says where its window comes up, this one grows till both are the same, and then it's over it
    void launch()
    {
        go(OPENING); opensAt = tick();
        if (film) return;
        const std::wstring exe = app + L"\\bin\\Minaudacity4.exe", in = app + L"\\bin";
        RECT me; GetWindowRect(hwnd, &me);
        const POINT middle { me.left + ox + cardW / 2, me.top + oy + cardH / 2 };
        // on a second screen w/ another scale the app wouldn't end up as big as its first window, so it just opens there as always
        const bool same = GetDpiForWindow(hwnd) == GetDpiForSystem();
        if (same) SetEnvironmentVariableW(handover::FROM, (std::to_wstring(reinterpret_cast<UINT_PTR>(hwnd)) + L" " + std::to_wstring(middle.x) + L" " + std::to_wstring(middle.y)).c_str());
        std::wstring line = L"\"" + exe + L"\"";
        STARTUPINFOW si { sizeof si };
        PROCESS_INFORMATION pi {};
        const bool ok = CreateProcessW(exe.c_str(), line.data(), nullptr, nullptr, FALSE, 0, nullptr, in.c_str(), &si, &pi);
        SetEnvironmentVariableW(handover::FROM, nullptr);
        if (!ok) return go(CLOSING);
        AllowSetForegroundWindow(pi.dwProcessId);
        CloseHandle(pi.hThread); CloseHandle(pi.hProcess);
        if (!same) go(CLOSING);
    }
    void take()
    {
        const RECT w { taken.left, taken.top, taken.right, taken.bottom };
        if (hidden) {
            // the app's window, before anything else is seen
            if (!arrange({ (w.left + w.right) / 2, (w.top + w.bottom) / 2 }, GetDpiForWindow(from), &w)) { quit = true; return; }
            at(taken);
            RECT me; GetWindowRect(hwnd, &me);
            appRound = taken.round / s;
            br = taken.radius / s; bx = appAt.left + taken.x / s; by = appAt.top + taken.y / s;
            grow.jump(1); fly.jump(1); card.jump(1); disc.jump(R); seen.jump(0); seen.to = 1;
            edges();
            hidden = false; covers = wants = true; clock = since = 0;
            draw(); see(0); chain->Present(1, 0);
            front(); icon(false);
        } else if (state == OPENING) {
            if (!reach(grown(w, int(std::ceil(ROOM * s))))) return go(CLOSING);
            at(taken);
            // the button goes straight to its place in there, and the app's words come out of it
            appRound = ROUND; br = taken.radius / s; bx = appAt.left + taken.x / s; by = appAt.top + taken.y / s;
            go(GROWING);
            grow.to = 1; edges();
        }
    }
    // the app isn't there yet but this one still has the front. w/o it windows would bring up what was behind, right over the app
    void lingers()
    {
        if (GetForegroundWindow() != hwnd && lost < 0) { lost = tick(); icon(false); }
        DWORD theirs = 0, id = 0; GetWindowThreadProcessId(next, &theirs);
        bool shade = false;
        for (HWND h = nullptr; lost >= 0 && (h = FindWindowExW(nullptr, h, L"MinaudacityShadow", nullptr));) { GetWindowThreadProcessId(h, &id); shade |= IsWindowVisible(h) && (!theirs || id == theirs); }
        if (!pale && (shade || (lost >= 0 && tick() - lost > 4) || tick() - shownAt > 20)) { pale = true; seen.k = 14; seen.to = 0; }
    }
    void ended(DWORD code)
    {
        if (process) CloseHandle(process);
        process = nullptr;
        if (code == 0 && phase < OFFLINE) { ended_ = true; return; }
        wants = false;
        go(FAILED);
        tell(phase == OFFLINE ? L"One part has to come from the internet. Connect, then press Again." : phase == REFUSED ? L"Windows didn’t take that part. Restart it, then try again." : L"That didn’t work. Press Again to give it another try.");
    }

    // the last bit of it nobody would see, but it would leave a rim around the button
    float opened() const { return hold((card.x - .015f) / .985f); }
    bool step(float dt)
    {
        if (still) dt = 5;
        clock += dt;
        if (covers || seen.x != seen.to) {
            bool on = seen.step(dt);
            if (covers && seen.x > .98f) { seen.jump(1); on = false; }
            see(seen.x);
            // it lies over the app now, that one can go, and it gets smaller
            if (covers && !on) { covers = false; clock = since = 0; ask(from, handover::COVERS, 0, 200); icon(true); grow.to = fly.to = 0; }
            if (covers) return true;
        }
        if (state == UNDER) { quit |= pale && seen.x < .01f; return pale; }
        const float t = clock - since;
        if (process) { DWORD code = 0; if (WaitForSingleObject(process, 0) == WAIT_OBJECT_0) { GetExitCodeProcess(process, &code); ended(code); } }

        const bool closing = state == CLOSING, run = state == RUNNING;
        // ---- how far, always a bit on the move so nobody thinks it stopped
        if (run) {
            // the setup needs two seconds or three before it tells anything, it goes on slowly by itself then. after that it's what is really done
            const float alone = .2f * (1 - std::exp(-std::max(0.f, t - .3f) / 1.8f));
            if (told > 0 && first < 0) first = std::max(far_.to, alone);
            const float is = ended_ || phase >= LOADING ? 1 : first < 0 ? alone : first + (.98f - first) * told;
            far_.to = std::max(far_.to, is);
            // the whole way takes at least this long, or nobody sees it happen
            far_.to = std::min(far_.to, hold((t - .85f) / 2.4f));
        }
        far_.k = (ended_ || phase >= LOADING) && t > 3 ? 6.5f : 3.2f;
        bool moves = far_.step(dt);
        const bool gone = run && t > .8f;
        place.to = run ? bye ? mix(CX, LEFT, far_.x) : mix(X0 + SMALL, CX, far_.x) : CX;
        place.k = gone && t > 1.7f ? 16.f : bye && state == DONE ? 4.6f : 7.f;
        moves |= place.step(dt);
        const bool there = run && (bye ? far_.x > .992f && place.x - LEFT < 7 : far_.x > .999f && std::fabs(place.x - CX) < 1);
        // ---- the glass. it empties, fills up w/ what comes in, and is the button again
        if (there && phase >= LOADING && !glass) { glass = true; poured = clock; }
        const float in_ = clock - poured;
        const bool pours = glass && run && phase == LOADING && !ended_;
        level.to = pours && disc.x > R - 14 ? came * .985f : FULL; level.k = pours && in_ < 1.6f ? 4.2f : 5.5f; moves |= level.step(dt);
        rain.to = pours && in_ > .7f ? 1.f : 0; rain.k = rain.to > 0 ? 5.f : 10.f; moves |= rain.step(dt);
        number.to = pours && in_ > 1.1f ? 1.f : 0; moves |= number.step(dt);
        inner.to = glass && run && !pours && level.x > 1 && number.x < .04f ? 1.f : 0; moves |= inner.step(dt);
        // nothing left of the name, so it turns around and says bye
        if (bye && there && ended_) { if (folder && GetFocus() == folder) SetFocus(key); go(DONE); title = L"Bye"; spell(true); tell(keeps ? L"Minaudacity is gone. Your sound files are still there." : L"Minaudacity and its settings are gone. Your sound files are still there."); return true; }
        const bool returns = bye && state == DONE && place.x < CX - 4;
        if (there && ended_ && (!glass || (level.x > 1.08f && in_ > 1.4f))) { go(DONE); if (!now) tell(L"It’s in. You’ll find it in the Start menu too."); }
        // nobody has to press it
        if (now && state == READY && !wants && !asks && clock > 1.6f) press();
        // and from the app the setup already works while the name is written
        if (from && state == READY && !asks && begun >= 0 && clock > 1.6f) this->run();
        if (now && state == DONE && t > .45f) press();
        moves |= (now && (state == READY || state == DONE)) || state == OPENING;
        if (state == OPENING && tick() - opensAt > 8) go(CLOSING);
        // ---- from the app's window and into the new one
        const bool out = state == GROWING;
        fly.to = out ? 1.f : 0; fly.k = out ? 9 + 12 * hold(fly.x) : 12.f; grow.k = out ? 9 + 12 * hold(grow.x) : 8.f; // it comes in quickly, the last pixels would take as long as all the others
        const bool goes = grow.step(dt);
        moves |= goes; moves |= fly.step(dt); moves |= choice.step(dt); moves |= onNo.step(dt); moves |= onLater.step(dt);
        if (roomy && !out && !goes && grow.x <= 0) edges();
        // close enough that nobody sees the rest, or it's an empty window for a while
        const bool same = std::fabs(1 - grow.x) * (appAt.right - appAt.left) * s < 2.5f;
        if (out && same) { grow.jump(1); fly.jump(1); go(UNDER); tells = true; return true; }

        disc.to = closing && opened() <= 0 ? 0 : (run && !glass) || returns ? SMALL : R;
        disc.k = run ? (glass ? 9.f : 7.5f) : closing ? 18.f : state == DONE ? 9.f : 14.f;
        moves |= disc.step(dt);
        card.to = closing ? 0 : from || clock > .2f ? 1.f : 0;
        card.k = closing ? 12.f : 8.f;
        moves |= card.step(dt);
        const bool in = clock > .95f && !closing && !out;
        line.to = in && said == want ? 1.f : 0; line.k = line.to > 0 ? 9.f : 16.f; moves |= line.step(dt);
        if (said != want && line.x < .02f) { said = want; moves = true; }
        legal.to = clock > 1.18f && !closing && !out ? 1.f : 0; legal.k = closing || out ? 18.f : 8.f; moves |= legal.step(dt);
        shut.to = clock > 1.3f && !closing && stops() && !comes_() ? 1.f : 0; moves |= shut.step(dt);
        // ---- the folder, as wide as its words
        pill.to = !update && clock > 1.05f && (state == READY || (state == FAILED && !deletes)) ? 1.f : 0; pill.k = pill.to > 0 ? 9.f : 18.f; moves |= pill.step(dt);
        path.to = where == whereTo ? 1.f : 0; moves |= path.step(dt);
        if (where != whereTo && path.x < .02f) { where = whereTo; const float w = width(text(where, 13, -.004f).Get()) + (bye ? 66 : 50); if (long_.x <= 0) long_.jump(w); else long_.to = w; moves = true; }
        moves |= long_.step(dt);
        onPill.to = overPill == 1 || downPill == 1 || (folder && GetFocus() == folder) ? 1.f : 0; moves |= onPill.step(dt);
        if (bye) {
            const float opens = state == READY && over ? down ? .45f : 1.f : 0;
            for (int i = 0; i < 4; ++i) { lidV += ((opens - lid) * 300 - lidV * 15) * dt / 4; lid += lidV * dt / 4; }
            if (std::fabs(lid - opens) < .002f && std::fabs(lidV) < .02f) { lid = opens; lidV = 0; } else moves = true;
            kept.to = keeps ? 1.f : 0;
            // the answers need its place, so it goes one further down
            sits.to = questions() ? DOWN : PILL; if (pill.x <= 0) sits.jump(sits.to); moves |= sits.step(dt);
            moves |= kept.step(dt);
        }
        choice.to = questions() && clock > 1.05f && !closing ? 1.f : 0; choice.k = choice.to > 0 ? 9.f : 18.f;
        onNo.to = overPill == 2 || downPill == 2 || (no && GetFocus() == no) ? 1.f : 0; onLater.to = overPill == 3 || downPill == 3 || (later && GetFocus() == later) ? 1.f : 0;
        moves |= digits.step(dt);
        onX.to = overShut || downShut ? 1.f : 0; moves |= onX.step(dt);
        hover.to = (over || down) && (stops() || state == DONE) && state != RUNNING && !closing ? (down ? -.6f : 1.f) : 0; moves |= hover.step(dt);
        if (says_ != button() && label.x < .02f) says_ = button();
        label.to = !run && !closing && !out && clock > .4f && fly.x < .3f && says_ == button() && !comes_() && disc.x > R - 9 && inner.x < .04f && number.x < .04f && level.x > 1 ? 1.f : 0; label.k = bye && run ? 9.f : run || closing || out ? 34.f : 11.f; moves |= label.step(dt);

        // ---- and every stroke of the name knows by itself what it wants to be
        for (Column& c : cols) {
            const float x = (c.x + P / 2.f) / s, away = CX - R - x;
            if (closing) { c.seen.to = 0; c.seen.k = 24; }
            // the name is sound again and gone, from the button on
            else if (out) { const float at = std::max(0.f, away) / 2600; if (t > at) { c.v.k = 26; c.v.to = c.amp.to = 1; } if (t > at + .07f) { c.seen.k = 24; c.seen.to = 0; } }
            else if (bye && run) {
                const float d = place.x - x;
                c.v.k = 15;
                if (t < .55f) { c.amp.to = .5f; }
                else if (d < 0) { c.seen.k = 34; c.seen.to = 0; }
                else if (d < MOUTHFUL) { c.v.to = c.amp.to = 1; }
                else { c.v.to = 0; c.amp.to = .5f; }
            } else if (bye && state == DONE) {
                const float d = place.x - x;
                c.v.k = 12; c.seen.k = 18;
                if (returns && d < 0) { c.v.to = 1; c.amp.to = 0; }
                else if (returns && d < TAIL) { c.v.to = c.seen.to = 1; c.amp.to = d > SMALL ? 1.f : .4f; }
                else { c.v.to = 0; c.seen.to = 1; c.amp.to = .5f; }
            }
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
                const float hit = (from ? .4f : .5f) + std::max(0.f, away) / 1000;
                if (clock > hit) { c.seen.to = 1; c.amp.to = clock < hit + .2f ? 1.f : .4f; if (clock > hit + .2f) c.v.to = 0; }
            } else { c.v.to = 0; c.seen.to = 1; }
            moves |= c.v.step(dt); moves |= c.amp.step(dt); moves |= c.seen.step(dt);
        }
        if (closing && opened() <= 0 && disc.x < 1) quit = true;
        return moves || run || clock < 1.8f || closing;
    }

    // ---- where the button is, on its way from the app's window or into it
    float buttonX() const { return mix(place.x, bx, fly.x); }
    float buttonY() const { return mix(MID, by, fly.x); }

    // ---- how it looks
    void bar(float x, float y, float w, float h) { h = std::max(h, w); g->FillRoundedRectangle({ { x, y, x + w, y + h }, w / 2, w / 2 }, brush.Get()); }
    void draw()
    {
        g->SetTarget(back.Get());
        g->BeginDraw();
        g->SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);
        g->SetTransform(D2D1::Matrix3x2F::Identity());
        g->Clear(D2D1::ColorF(0, 0));
        const float o = opened(), r = disc.x, X = buttonX(), Y = buttonY(), w = grow.x, round = mix(std::max(0.f, r - 1), mix(ROUND, appRound, w), o);
        const D2D1_ROUNDED_RECT shape { { mix(CX - r + 1, mix(0, appAt.left, w), o), mix(MID - r + 1, mix(0, appAt.top, w), o), mix(CX + r - 1, mix(W, appAt.right, w), o), mix(MID + r - 1, mix(H, appAt.bottom, w), o) }, round, round };
        const bool full = o > .9995f && w <= 0;
        ComPtr<ID2D1Layer> layer;
        if (r > .5f && o > .001f) {
            if (full && plate) { g->DrawBitmap(plate.Get()); g->SetTransform(dip()); }
            else {
                ComPtr<ID2D1CommandList> list;
                g->CreateCommandList(&list);
                g->SetTarget(list.Get()); g->SetTransform(dip()); paint(ground); g->FillRoundedRectangle(shape, brush.Get()); list->Close();
                if (full) g->CreateBitmap(back->GetPixelSize(), nullptr, 0, D2D1::BitmapProperties1(D2D1_BITMAP_OPTIONS_TARGET, D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED)), &plate);
                shade->SetInput(0, list.Get());
                for (ID2D1Bitmap1* to : { full ? plate.Get() : nullptr, back.Get() }) if (to) {
                    g->SetTarget(to); g->SetTransform(D2D1::Matrix3x2F::Identity());
                    if (to == plate.Get()) g->Clear(D2D1::ColorF(0, 0));
                    // the app has two, one far and wide and one close to the edge, see winwindowshadow.cpp
                    if (w > 0) {
                        shade->SetValue(D2D1_SHADOW_PROP_BLUR_STANDARD_DEVIATION, 4 * s); shade->SetValue(D2D1_SHADOW_PROP_COLOR, D2D1::Vector4F(0, 0, 0, .14f * w));
                        g->DrawImage(shade.Get(), D2D1::Point2F(0, 2 * s));
                    }
                    shade->SetValue(D2D1_SHADOW_PROP_BLUR_STANDARD_DEVIATION, mix(13, 19, w) * s);
                    shade->SetValue(D2D1_SHADOW_PROP_COLOR, D2D1::Vector4F(0, 0, 0, mix(dark ? .42f : .24f, .3f, w) * soft(o * 3)));
                    g->DrawImage(shade.Get(), D2D1::Point2F(0, mix(8, 11, w) * s)); g->DrawImage(list.Get());
                }
                g->SetTransform(dip());
                ComPtr<ID2D1RoundedRectangleGeometry> cut;
                factory->CreateRoundedRectangleGeometry(shape, &cut);
                if (!full) { g->CreateLayer(&layer); g->PushLayer(D2D1::LayerParameters(D2D1::InfiniteRect(), cut.Get()), layer.Get()); }
            }
            inside(r, X);
            // the app's thin line, its window looks like that before anything is in it
            if (w > 0) {
                const float line_ = std::floor(s) / s, in = line_ / 2;
                g->SetTransform(dip()); paint({ mix(ground.r, ink.r, .09f), mix(ground.g, ink.g, .09f), mix(ground.b, ink.b, .09f) }, w);
                g->DrawRoundedRectangle({ { shape.rect.left + in, shape.rect.top + in, shape.rect.right - in, shape.rect.bottom - in }, std::max(0.f, round - in), std::max(0.f, round - in) }, brush.Get(), line_);
            }
        }
        // ---- the button, it moves a little with what it records
        g->SetTransform(dip());
        const float rec = state == RUNNING && !glass ? soft((clock - since - .9f) / .5f) * (bye ? 4.5f : 2.4f) * wander(77, clock * (bye ? 11 : 7)) : 0, big = mix(r + 3 * hover.x * soft((r - 40) / 30) + rec, br, hold(fly.x * 1.2f));
        if (level.x < FULL - .01f || rain.x > .004f || number.x > .004f) pour(X, big);
        else if (big > .3f) { paint(pastel); g->FillEllipse({ { X, Y }, big, big }, brush.Get()); }
        if (inner.x > .004f) for (int j = -8; j <= 8; ++j) {
            const float w = 3, h = w + 66 * (1 - j * j / 81.f) * (.2f + .8f * wander(j + 300, clock * 8)) * soft(inner.x);
            paint(onPastel, hold(inner.x)); bar(X + j * 6 - w / 2, MID - h / 2, w, h);
        }
        if (label.x > .004f && !says_.empty()) {
            paint(onPastel, hold(label.x));
            if (says_ == L"Delete") trash(X, Y, r);
            else {
            const float size = 22;
            const auto t = text(says_, size, -.022f);
            g->DrawTextLayout({ X - (width(t.Get()) + .022f * size) / 2, Y + 8 - base(t.Get()) }, t.Get(), brush.Get());
            }
        }
        // running out at the side it's gone at the edge of the window
        if (layer) g->PopLayer();
        g->EndDraw();
        g->SetTarget(nullptr);
    }
    // the face next to the word, the same strokes as the ones next to thank you on the website's button, only sad, and smaller,
    // next to letters this thin it was louder than the word.
    // it's part of the word, so it comes out of the sound like the letters
    void sigh(float x, float y)
    {
        const float k = SIZE * .0062f;
        const auto at_ = [&](float a, float b) { return D2D1_POINT_2F { x + .29f * SIZE + (a - 24) * k, y - .27f * SIZE + (b - 126) * k }; };
        for (float e : { 48.f, 208.f }) g->FillEllipse({ at_(e, 128), 24 * k, 24 * k }, brush.Get());
        ComPtr<ID2D1PathGeometry> mouth;
        ComPtr<ID2D1GeometrySink> to;
        factory->CreatePathGeometry(&mouth); mouth->Open(&to);
        to->BeginFigure(at_(93, 152), D2D1_FIGURE_BEGIN_HOLLOW);
        to->AddBezier({ at_(98, 104), at_(158, 104), at_(163, 152) });
        to->EndFigure(D2D1_FIGURE_END_OPEN); to->Close();
        g->DrawGeometry(mouth.Get(), brush.Get(), 19 * k, round_());
    }
    // the trash can, on a grid of 24. all of it is one line, so nothing gets darker where two meet while it fades.
    // the lid turns around its right end, and falling shut it bounces off the can instead of going into it
    void trash(float X, float Y, float r)
    {
        const float k = 2.5f * r / R, open = std::fabs(lid), a = open * .4f, c = std::cos(a), n = std::sin(a);
        const auto can = [&](float x, float y) { return D2D1_POINT_2F { X + (x - 12) * k, Y + (y - 12.4f) * k }; };
        const auto top = [&](float x, float y) { x -= 19.4f; y -= 6.6f; return can(19.4f + x * c - y * n, 6.6f + x * n + y * c - open * 1.1f); };
        ComPtr<ID2D1PathGeometry> all;
        ComPtr<ID2D1GeometrySink> to;
        factory->CreatePathGeometry(&all); all->Open(&to);
        const auto from = [&](D2D1_POINT_2F p) { to->BeginFigure(p, D2D1_FIGURE_BEGIN_HOLLOW); };
        const auto ends_ = [&] { to->EndFigure(D2D1_FIGURE_END_OPEN); };
        from(can(6.3f, 6.6f)); to->AddLine(can(7, 18.1f)); to->AddBezier({ can(7.1f, 19.6f), can(8, 20.4f), can(9.4f, 20.4f) });
        to->AddLine(can(14.6f, 20.4f)); to->AddBezier({ can(16, 20.4f), can(16.9f, 19.6f), can(17, 18.1f) }); to->AddLine(can(17.7f, 6.6f)); ends_();
        for (float x : { 10.1f, 13.9f }) { from(can(x, 10.8f)); to->AddLine(can(x, 16.3f)); ends_(); }
        from(top(4.6f, 6.6f)); to->AddLine(top(19.4f, 6.6f)); ends_();
        from(top(9, 6.6f)); to->AddLine(top(9, 5.6f)); to->AddBezier({ top(9, 4.4f), top(9.7f, 3.8f), top(10.8f, 3.8f) }); to->AddLine(top(13.2f, 3.8f)); to->AddBezier({ top(14.3f, 3.8f), top(15, 4.4f), top(15, 5.6f) }); to->AddLine(top(15, 6.6f)); ends_();
        to->Close();
        g->DrawGeometry(all.Get(), brush.Get(), 1.5f * k, round_());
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
                const float u = hold(c.v.x), center = (c.x + P / 2.f) / s;
                const bool eats = bye && state == RUNNING && u > SLIT;
                const float a = hold(c.seen.x) * (eats ? center < X ? 1.f : 0.f : soft((std::fabs(center - X) - r - 3) / 7));
                if (a < .003f) continue;
                // close to the button it gets thin and quick, like going down a drain
                const float near_ = eats ? hold(1 - (X - center - r * .4f) / 74) : 0, pull = near_ * near_;
                const float at0 = c.x + (P - S) / 2, bx = eats ? std::min(at0 + pull * 20 * s, X * s - S / 2.f) : at0;
                if (u < SLIT) {
                    if (!c.ink && c.runs.empty() && u <= 0) { g->DrawBitmap(word.Get(), D2D1_RECT_F { c.x, 0, c.x + P, float(cardH) }, a, D2D1_INTERPOLATION_MODE_NEAREST_NEIGHBOR, D2D1_RECT_F { c.x, 0, c.x + P, float(cardH) }); continue; }
                    const float w = mix(float(P), float(S), soft(u / SLIT)), x = c.x + (P - w) / 2;
                    const D2D1_RECT_F at_ { x, 0, x + w, float(cardH) };
                    g->DrawBitmap(word.Get(), at_, a, D2D1_INTERPOLATION_MODE_LINEAR, at_);
                    continue;
                }
                paint(ink, a);
                const float e = soft((u - SLIT) / .52f), m = soft((u - SLIT) / .84f);
                const float most = mix(float(cardH), r * 1.1f * s, soft(near_ * 1.15f));
                const float sound = LOUD * s * c.loud * (.3f + .7f * wander(c.i, t)) * hold(c.amp.x), h = std::min(most, mix(c.ink ? mix(c.ink, c.near_, e) : 0, std::max(sound, float(S)), m));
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
        if (legal.x > .004f && !bye) {
            const auto t = text(L"Free. A modified version of Audacity® by Mina Vian, not made or endorsed by the Audacity Team. GNU GPL 3.", 12, -.002f);
            paint(ink3, hold(legal.x)); g->DrawTextLayout({ X0 + 5, LEGAL - base(t.Get()) }, t.Get(), brush.Get());
        }
        if (pill.x > .004f && long_.x > 1) {
            // whole pixels, or the words in it shiver on the way
            const float at_ = bye ? std::round(sits.x * s) / s : PILL;
            const float a = hold(pill.x), l = X0 + 4, w = long_.x, h = 15, x = l + 13, y = at_ - 5.5f;
            lift(onPill.x, a); g->FillRoundedRectangle({ { l, at_ - h, l + w, at_ + h }, h, h }, brush.Get());
            if (bye) {
                // a switch, full while the settings stay
                const float on = hold(kept.x), left = l + 10, r_ = 8;
                paint({ mix(mix(ground.r, ink.r, .26f), pastel.r, on), mix(mix(ground.g, ink.g, .26f), pastel.g, on), mix(mix(ground.b, ink.b, .26f), pastel.b, on) }, a);
                g->FillRoundedRectangle({ { left, at_ - r_, left + 27, at_ + r_ }, r_, r_ }, brush.Get());
                paint(hex(0xffffff), a); g->FillEllipse({ { left + r_ + 11 * on, at_ }, r_ - 2.2f, r_ - 2.2f }, brush.Get());
            }
            if (!sheet) {
                factory->CreatePathGeometry(&sheet);
                ComPtr<ID2D1GeometrySink> k; sheet->Open(&k);
                const auto corner = [&](float px_, float py_, float ex, float ey) { k->AddQuadraticBezier({ { px_, py_ }, { ex, ey } }); };
                k->BeginFigure({ 0, 2 }, D2D1_FIGURE_BEGIN_HOLLOW); corner(0, 0, 2, 0); k->AddLine({ 4.6f, 0 }); corner(5.4f, 0, 5.9f, .6f); k->AddLine({ 7, 2 }); k->AddLine({ 12, 2 }); corner(14, 2, 14, 4);
                k->AddLine({ 14, 9 }); corner(14, 11, 12, 11); k->AddLine({ 2, 11 }); corner(0, 11, 0, 9); k->EndFigure(D2D1_FIGURE_END_CLOSED); k->Close();
            }
            if (!bye) g->SetTransform(D2D1::Matrix3x2F::Translation(x, y) * dip()), paint(ink2, a), g->DrawGeometry(sheet.Get(), brush.Get(), 1.3f, round_()); g->SetTransform(dip());
            const auto t = text(where, 13, -.004f);
            paint({ mix(ink2.r, ink.r, onPill.x), mix(ink2.g, ink.g, onPill.x), mix(ink2.b, ink.b, onPill.x) }, a * hold(path.x)); g->DrawTextLayout({ l + (bye ? 47 : 34), at_ + 4.7f - base(t.Get()) }, t.Get(), brush.Get());
        }
        // ---- the other two answers
        if (choice.x > .004f) for (int i : { 2, 3 }) {
            const D2D1_RECT_F q = answerAt(i);
            const float on = i == 2 ? onNo.x : onLater.x, a = hold(choice.x);
            const auto t = text(i == 2 ? NO : LATER, 14, -.006f);
            lift(on, a); g->FillRoundedRectangle({ q, (q.bottom - q.top) / 2, (q.bottom - q.top) / 2 }, brush.Get());
            paint({ mix(ink2.r, ink.r, on), mix(ink2.g, ink.g, on), mix(ink2.b, ink.b, on) }, a); g->DrawTextLayout({ q.left + 17, PILL + 5 - base(t.Get()) }, t.Get(), brush.Get());
        }
        if (shut.x > .004f) {
            const float q = 5, x = W - 38, y = 38, a = hold(shut.x);
            lift(onX.x, a);
            g->FillEllipse({ { x, y }, 17, 17 }, brush.Get());
            paint(ink, a); g->DrawLine({ x - q, y - q }, { x + q, y + q }, brush.Get(), 1.6f, round_()); g->DrawLine({ x + q, y - q }, { x - q, y + q }, brush.Get(), 1.6f, round_());
        }
    }

    // ---- the window
    static constexpr const wchar_t *NO = L"Don’t save", *LATER = L"Not now";
    D2D1_RECT_F answerAt(int i)
    {
        const float a = X0 + 4, w = width(text(NO, 14, -.006f).Get()) + 34;
        if (i == 2) return { a, PILL - 17, a + w, PILL + 17 };
        return { a + w + 8, PILL - 17, a + w + 8 + width(text(LATER, 14, -.006f).Get()) + 34, PILL + 17 };
    }
    float dipX(POINT p) const { return (p.x - ox) / s; }
    float dipY(POINT p) const { return (p.y - oy) / s; }
    bool onDisc(POINT p) const { const float x = dipX(p) - CX, y = dipY(p) - MID; return x * x + y * y < R * R; }
    bool onShut(POINT p) const { const float x = dipX(p) - W + 38, y = dipY(p) - 38; return x * x + y * y < 20 * 20; }
    // 1 the folder, 2 not saving, 3 not now
    int onRow(POINT p)
    {
        const float x = dipX(p), y = dipY(p);
        if (state != READY && state != FAILED) return 0;
        if (questions() && std::fabs(y - PILL) <= 17) for (int i : { 2, 3 }) { const D2D1_RECT_F q = answerAt(i); if (x > q.left && x < q.right) return i; }
        return !update && !deletes && std::fabs(y - (questions() ? DOWN : PILL)) <= 17 && x > X0 + 4 && x < X0 + 4 + long_.x;
    }
    void row(int i) { if (i == 1) bye ? flip() : pick(); else if (i == 2) answer(false); else if (i == 3) go(CLOSING); }
    LRESULT got(UINT m, WPARAM w, LPARAM l)
    {
        switch (m) {
        case WM_MOUSEMOVE: {
            const POINT p { GET_X_LPARAM(l), GET_Y_LPARAM(l) };
            if (drag) { POINT c; GetCursorPos(&c); SetWindowPos(hwnd, nullptr, c.x - held.x, c.y - held.y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE); return 0; }
            over = onDisc(p); overShut = onShut(p) && stops(); overPill = onRow(p);
            TRACKMOUSEEVENT e { sizeof e, TME_LEAVE, hwnd, 0 }; TrackMouseEvent(&e);
            return 0;
        }
        case WM_MOUSELEAVE: over = overShut = false; overPill = 0; return 0;
        case WM_LBUTTONDOWN: {
            const POINT p { GET_X_LPARAM(l), GET_Y_LPARAM(l) };
            if (covers || leaves()) return 0;
            SetCapture(hwnd); down = onDisc(p); downShut = onShut(p) && stops(); downPill = onRow(p); drag = !(down && state != RUNNING) && !downShut && !downPill; held = p;
            return 0;
        }
        case WM_LBUTTONUP: {
            const POINT p { GET_X_LPARAM(l), GET_Y_LPARAM(l) };
            const bool a = down && onDisc(p) && !drag, b = downShut && onShut(p), f = downPill && onRow(p) == downPill;
            const int i = downPill;
            down = downShut = drag = false; downPill = 0; ReleaseCapture();
            if (a) press(); else if (b) go(CLOSING); else if (f) row(i);
            return 0;
        }
        case WM_CAPTURECHANGED: down = downShut = drag = false; downPill = 0; return 0;
        case WM_SETCURSOR: {
            POINT p; GetCursorPos(&p); ScreenToClient(hwnd, &p);
            SetCursor(LoadCursor(nullptr, ((stops() || state == DONE) && state != RUNNING && onDisc(p)) || (stops() && onShut(p)) || onRow(p) ? IDC_HAND : IDC_ARROW));
            return TRUE;
        }
        case WM_SETFOCUS: if (key) SetFocus(key); return 0;
        case WM_COMMAND: if (LOWORD(w) == IDCANCEL) { if (stops()) go(CLOSING); } else if (HIWORD(w) == BN_CLICKED) { const int i = LOWORD(w); if (i == IDOK) press(); else if (i >= 11) row(i - 10); } return 0;
        case WM_CLOSE: if (stops()) go(CLOSING); return 0;
        case WM_QUERYENDSESSION: return state != RUNNING;
        case WM_DPICHANGED: {
            if (hidden || covers || leaves() || LOWORD(w) == std::lround(s * 96)) return 0;
            // it stays under the pointer, wherever it is held
            RECT me; GetWindowRect(hwnd, &me);
            const float k = LOWORD(w) / 96.f / s;
            POINT c; GetCursorPos(&c);
            const float dx = (c.x - me.left - ox) * k, dy = (c.y - me.top - oy) * k;
            const float x = me.left + ox + cardW / 2.f, y = me.top + oy + cardH / 2.f;
            arrange(drag ? POINT { LONG(c.x - dx + cardW * k / 2), LONG(c.y - dy + cardH * k / 2) } : POINT { LONG(x), LONG(y) }, LOWORD(w));
            GetWindowRect(hwnd, &me); held = { c.x - me.left, c.y - me.top };
            return 0;
        }
        case WM_TIMER:
            if (state == UNDER) lingers();
            // the app went before it said where it is, somebody closed it after the answer. the update goes on w/o it
            else if (hidden && !IsWindow(from)) { from = nullptr; hidden = false; wants = true; shownAt = tick(); appear(); }
            else watch();
            return 0;
        case WM_COPYDATA: {
            const COPYDATASTRUCT* d = reinterpret_cast<COPYDATASTRUCT*>(l);
            if (!d || d->dwData != handover::PLACE || d->cbData != sizeof taken || !(hidden ? HWND(w) == from : state == OPENING)) return FALSE;
            taken = *static_cast<const handover::Place*>(d->lpData);
            if (!hidden) next = HWND(w);
            PostMessageW(hwnd, TAKES, 0, 0);
            return TRUE;
        }
        case TAKES: take(); return 0;
        case GONE:
            if (state == RUNNING && w && !ours(app)) ended_ = true;
            else if (state == RUNNING) { go(FAILED); tell(L"That didn’t work. Restart Windows, then delete it once more."); }
            return 0;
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
        if (m == handover::message()) {
            if (w == handover::NOT_NOW && hidden) quit = true;
            if (w == handover::STAYS && sent) stays();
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
        // over the app when that is open, else in the middle of the screen the pointer is on
        const HWND of = from ? from : update || bye ? appWindow(app + L"\\bin\\Minaudacity4.exe", nullptr) : nullptr;
        RECT a;
        if (!of || IsIconic(of) || !GetWindowRect(of, &a)) {
            MONITORINFO info { sizeof info }; GetMonitorInfoW(MonitorFromPoint(p, MONITOR_DEFAULTTOPRIMARY), &info);
            a = info.rcWork;
        }
        const POINT middle { (a.left + a.right) / 2, (a.top + a.bottom) / 2 };
        hwnd = CreateWindowExW(WS_EX_NOREDIRECTIONBITMAP | WS_EX_APPWINDOW, c.lpszClassName, L"Minaudacity", WS_POPUP | WS_SYSMENU | WS_MINIMIZEBOX | WS_CLIPCHILDREN, middle.x, middle.y, 10, 10, nullptr, nullptr, me, this);
        if (!hwnd) return false;
        // real buttons nobody sees, for the keyboard and for whoever has the screen read to them
        // they are one pixel in the middle of what is drawn, for keys and screen readers. the pointer has to go through, on that pixel
        // the window thought it had left
        static WNDPROC plain = nullptr;
        const auto make = [&](const std::wstring& t, int id, bool there) {
            const HWND b = CreateWindowExW(0, L"BUTTON", t.c_str(), WS_CHILD | WS_TABSTOP | (there ? WS_VISIBLE : 0) | (id == IDOK ? BS_DEFPUSHBUTTON : 0), 0, 0, 1, 1, hwnd, reinterpret_cast<HMENU>(UINT_PTR(id)), me, nullptr);
            plain = reinterpret_cast<WNDPROC>(SetWindowLongPtrW(b, GWLP_WNDPROC, reinterpret_cast<LONG_PTR>(+[](HWND h, UINT m, WPARAM w, LPARAM l) -> LRESULT { return m == WM_NCHITTEST ? HTTRANSPARENT : CallWindowProcW(plain, h, m, w, l); })));
            return b;
        };
        key = make(L"", IDOK, true);
        if (!update) folder = make(L"Folder, " + app, 11, true);
        if (update || bye) { no = make(NO, 12, false); later = make(LATER, 13, false); }
        // the app says it when it doesn't want it anymore
        if (from) { hidden = true; if (!ask(from, handover::WAITS, reinterpret_cast<LPARAM>(hwnd), 3000)) return false; }
        return arrange(middle, GetDpiForWindow(hwnd));
    }
    void appear()
    {
        draw(); see(1); chain->Present(1, 0);
        front();
        watch();
    }
    int loop()
    {
        shownAt = tick();
        SetTimer(hwnd, 1, 100, nullptr);
        if (!hidden) appear();
        LARGE_INTEGER f, a, b; QueryPerformanceFrequency(&f); QueryPerformanceCounter(&a);
        bool moves = true;
        while (!quit) {
            MSG m;
            bool any = false;
            while (PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE)) { any = true; if (m.message == WM_QUIT) quit = true; if (!IsDialogMessageW(hwnd, &m)) { TranslateMessage(&m); DispatchMessageW(&m); } }
            if (hidden || (!moves && !any)) { if (!quit) WaitMessage(); QueryPerformanceCounter(&a); moves |= hidden; continue; }
            QueryPerformanceCounter(&b);
            const float dt = std::min(.034f, float(b.QuadPart - a.QuadPart) / f.QuadPart);
            a = b;
            moves = step(dt);
            draw();
            if (gaps) gaps->push_back(dt);
            // waits for the screen, however often that one shows a picture
            if (FAILED(chain->Present(1, 0))) return 1;
            if (tells) { tells = false; shownAt = tick(); PostMessageW(next, handover::message(), handover::ARRIVED, 0); }
        }
        DestroyWindow(hwnd);
        return 0;
    }
    std::vector<float>* gaps = nullptr;
};

struct Ask { std::wstring setup, app; int update, out; bool bye = false; HANDLE word = nullptr; HWND hwnd = nullptr; bool all = false; };
DWORD WINAPI run(void* p)
{
    Ask& ask = *static_cast<Ask*>(p);
    SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    {
        auto it = std::make_unique<Screen>();
        it->setup = ask.setup; it->app = ask.app; it->update = ask.update != 0; it->now = ask.update == 2;
        it->bye = ask.bye; it->word_ = ask.word; it->unsaved = it->bye && unnamed();
        // only when they are off in the app, windows' own switch doesn't count
        it->still = setting(L"ui", L"application\\reducedMotion") == L"true";
        const wchar_t* const of = wcsstr(GetCommandLineW(), L"/from=");
        if (it->now && of) { const HWND w = HWND(UINT_PTR(_wcstoui64(of + 6, nullptr, 10))); it->from = IsWindow(w) ? w : nullptr; it->gone = !it->from; }
        it->colors();
        // the app isn't there anymore, or it changed its mind. then there is nothing to do, also not for the plain wizard
        const bool there = !it->gone && it->open() && it->show();
        if (there) { it->place_(it->app); it->tell(it->want.empty() ? it->greeting() : it->want); it->said = it->want; ask.hwnd = it->hwnd; it->all = &ask.all; ask.out = it->loop(); }
        else {
            ask.out = it->gone || it->hidden ? 0 : 1;
            if (it->hwnd) DestroyWindow(it->hwnd);
        }
    }
    CoUninitialize();
    return 0;
}
// till one of them is there, and the thread that waits goes on answering windows
int waits(const HANDLE* h, DWORD n)
{
    DWORD got;
    while ((got = MsgWaitForMultipleObjects(n, h, FALSE, INFINITE, QS_ALLINPUT)) == WAIT_OBJECT_0 + n) { MSG m; while (PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE)) { TranslateMessage(&m); DispatchMessageW(&m); } }
    return int(got - WAIT_OBJECT_0);
}
Ask bye;
HANDLE byes = nullptr;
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
    waits(&t, 1);
    CloseHandle(t);
    return ask.out;
}
// the same for deleting it. comes back as soon as somebody pressed Delete and the app is closed, w/ the window, that one stays open.
// 0 when they changed their mind, -1 when it can't be shown
extern "C" __declspec(dllexport) int __stdcall ShowBye(const wchar_t* uninstaller, const wchar_t* app)
{
#ifdef _M_IX86
#pragma comment(linker, "/EXPORT:ShowBye=_ShowBye@8")
#endif
    bye.setup = uninstaller; bye.app = app; bye.update = 0; bye.out = 1; bye.bye = true;
    bye.word = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    byes = CreateThread(nullptr, 0, run, &bye, 0, nullptr);
    if (!byes) return -1;
    const HANDLE both[] { bye.word, byes };
    if (waits(both, 2) == 0) return int(reinterpret_cast<INT_PTR>(bye.hwnd));
    CloseHandle(byes); byes = nullptr;
    return bye.out ? -1 : 0;
}
// 1 when the settings go too
extern "C" __declspec(dllexport) int __stdcall ByeToAll()
{
#ifdef _M_IX86
#pragma comment(linker, "/EXPORT:ByeToAll=_ByeToAll@0")
#endif
    return bye.all;
}
// it's gone, or it isn't. comes back when the window is closed
extern "C" __declspec(dllexport) void __stdcall EndBye(int worked)
{
#ifdef _M_IX86
#pragma comment(linker, "/EXPORT:EndBye=_EndBye@4")
#endif
    if (!byes) return;
    PostMessageW(bye.hwnd, GONE, WPARAM(worked), 0);
    waits(&byes, 1);
    CloseHandle(byes); byes = nullptr;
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
