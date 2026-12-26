/*
 * Audacity: A Digital Audio Editor
 */
#pragma once

#include <windows.h>

#include <vector>

// "Drop audio in, or press ●". the button runs in along a line and the line swells into the letters, the same as write() and
// enter() in hush.js. it only paints, the window and the clock are in starter.cpp
class FirstLook
{
public:
    struct Color {
        float r, g, b;
    };
    struct Area {
        int left, top, right, low;
    };

    // paints into these pixels. plain is only the empty window, a file opened at the start has no words
    FirstLook(UINT32* pixels, SIZE size, float scale, bool plain);

    bool plays() const { return !m_words.mask.empty(); }
    float landed() const { return m_words.landed; }     // the button is there, from here on its ring breathes
    float done() const { return m_words.done; }         // all of it is written, everything in seconds

    // what is different at these two moments
    Area moving(float before, float time) const;
    // full is how much of the button is pink
    void paint(float time, float full, const Area& area);

private:
    // one of the two lines, cut into upright strokes like in hush.js
    struct Row {
        float base, end, mid;
        int top, low;
        struct Run {
            float a, b, off;
        };
        std::vector<std::vector<Run> > runs;
        std::vector<float> ink, near_, wide, line, down;
    };
    // everything in pixels and the heights from the top of its strip
    struct Words {
        int width = 0, height = 0, top = 0;
        float scale = 1, size = 0, y = 0, x0 = 0, x1 = 0, left = 0, bx = 0, by = 0, br = 0;
        Row rows[2];
        bool still = false;             // less motion, all of it is there at once
        std::vector<unsigned char> mask;

        int pitch = 0, stroke = 0, start = 0, count = 0;
        std::vector<float> passed;      // when the line gets to a stroke
        float landed = 0, done = 0;
    };
    struct Button {
        float x, y, radius;
    };

    void read();
    void guess();
    void cut();
    Button button(float time) const;
    void window();
    void dot(int x, int y, const Color& color, float seen, const Area& area);
    void bar(float x, float a, float b, float wide, const Area& area);
    void disc(float x, float y, float radius, float seen, const Area& area);

    UINT32* m_pixels;
    SIZE m_size;
    float m_scale;
    // light like the app when it's new, till the app has said something else
    Color m_ground { 238, 236, 231 }, m_ink { 22, 22, 21 }, m_picked { 255, 169, 198 };
    Words m_words;
};
