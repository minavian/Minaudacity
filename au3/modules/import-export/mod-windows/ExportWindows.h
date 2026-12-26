// writes m4a w/ the aac encoder that is part of windows, so nobody has to get ffmpeg for it
// Owner: Mina Vian. GPL-3.0, like the rest
#pragma once

#include "au3-import-export/ExportPlugin.h"

class ExportWindows final : public ExportPlugin
{
public:
    // a windows n has no encoder till somebody adds the media parts
    static bool Available();

    int GetFormatCount() const override;
    FormatInfo GetFormatInfo(int) const override;
    std::unique_ptr<ExportOptionsEditor> CreateOptionsEditor(int, ExportOptionsEditor::Listener* listener) const override;
    std::unique_ptr<ExportProcessor> CreateProcessor(int) const override;
};
