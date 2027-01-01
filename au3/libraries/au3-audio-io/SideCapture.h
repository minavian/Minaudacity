/*
 * Minaudacity
 * Owner: Mina Vian
 */
#pragma once

#include <atomic>
#include <cstddef>
#include <memory>
#include <string>
#include <thread>
#include <vector>

//! Recorded next to the microphone: what the computer plays, or a second microphone.
//! It has its own clock, pull() keeps it in step w/ the first microphone
class AUDIO_IO_API SideCapture
{
public:
    static constexpr size_t CHANNELS = 2;

    struct Microphone {
        std::string id;
        std::string name;
        bool isDefault = false;
    };
    //! all that are plugged in right now
    static std::vector<Microphone> microphones();

    //! microphone is its id, empty is what the computer plays.
    //! othersOnly leaves out what this app plays itself. windows drops a few ms now and then there, so only when it does play
    SideCapture(double rate, const std::string& microphone, bool othersOnly);
    ~SideCapture();

    SideCapture(const SideCapture&) = delete;
    SideCapture& operator=(const SideCapture&) = delete;

    void start();
    void stop();

    //! how long the microphone takes to get here, so both lie on top of each other
    void setDelay(double seconds);

    //! what is left of the first bit that has to go, it comes later than the microphone
    size_t early(size_t frames);

    //! always gives that many frames, silence when there is nothing. null throws them away. audio thread only
    void pull(float* left, float* right, size_t frames);

    //! capture side, also used by the tests
    void push(const float* interleaved, size_t frames);

private:
    void run();

    const double m_rate;
    const std::string m_microphone;
    const bool m_othersOnly;
    std::thread m_thread;
    std::atomic<bool> m_stop { false };

    // one writes, one reads, positions only ever grow
    std::vector<float> m_ring;
    const size_t m_size;
    std::atomic<size_t> m_written { 0 };
    std::atomic<size_t> m_read { 0 };

    std::vector<float> m_taps;
    double m_target = 0;
    size_t m_early = 0;
    double m_phase = 0;
    double m_step = 1;
    double m_fill = 0;
    bool m_runs = false;
};
