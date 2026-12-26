// opens everything windows itself can play, voice memos and other phone recordings (m4a, aac, 3gp, amr), wma, the sound of a video
// the decoders are part of windows, nothing to ship and nothing to install
// Owner: Mina Vian. GPL-3.0, like the rest
#pragma once

#include "au3-import-export/ImportPlugin.h"

class WindowsImportPlugin final : public ImportPlugin
{
public:
    WindowsImportPlugin();

    wxString GetPluginStringID() override;
    TranslatableString GetPluginFormatDescription() override;
    std::unique_ptr<ImportFileHandle> Open(const FilePath& filename, AudacityProject*) override;
};
