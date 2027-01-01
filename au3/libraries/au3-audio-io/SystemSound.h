/*
 * Minaudacity
 * Owner: Mina Vian
 */
#pragma once

#include <atomic>
#include <cstddef>
#include <memory>
#include <thread>
#include <vector>

//! What the computer plays right now. It has its own clock, pull() keeps it in step w/ the microphone
class AUDIO_IO_API SystemSound
{
public:
    static constexpr size_t CHANNELS = 2;

    //! othersOnly leaves out what this app plays itself. windows drops a few ms now and then there, so only when it does play
    SystemSound(double rate, bool othersOnly);
    ~SystemSound();

    SystemSound(const SystemSound&) = delete;
    SystemSound& operator=(const SystemSound&) = delete;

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

    bool stopRequested() const { return m_stop.load(); }

private:
    void run();

    const double m_rate;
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
