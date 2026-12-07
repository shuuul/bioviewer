import { useEffect, useMemo, useRef, useState } from "react";
import { StudioWorkspace } from "@molstudio/react";
import type { StudioWorkspaceHandle, WorkspaceTabSpec } from "@molstudio/react";
import type { MolStudio } from "@molstudio/core";
import type { ViewerSettings, WebviewConfig } from "../shared/webviewProtocol";
import { useVsCodeTheme } from "./hooks/useVsCodeTheme";
import { postToExtension, type ExtensionBridge } from "./services/extensionBridge";
import type { StudioEngineAssets } from "./services/studioEngines";
import { WorkspaceController } from "./services/workspaceController";

/** Mounts the controller once the initial tab's viewer reports ready; the ref is already set by then. */
function mountWhenReady(
  workspaceRef: React.RefObject<StudioWorkspaceHandle | null>,
  controller: WorkspaceController,
): (tab: WorkspaceTabSpec, studio: MolStudio) => void {
  let mounted = false;
  return (tab, studio) => {
    controller.handleTabReady(tab, studio);
    if (mounted || !workspaceRef.current) {
      return;
    }
    mounted = true;
    controller.mount(workspaceRef.current, tab, studio);
  };
}

export function App({
  config,
  bridge,
  engines,
}: {
  config: WebviewConfig;
  bridge: ExtensionBridge;
  engines: StudioEngineAssets;
}) {
  const theme = useVsCodeTheme();
  const [settings, setSettings] = useState(config.settings);
  const workspaceRef = useRef<StudioWorkspaceHandle>(null);
  const controller = useMemo(() => {
    const workspace = new WorkspaceController(postToExtension);
    bridge.attachWorkspace(workspace);
    return workspace;
  }, [bridge]);
  const onTabReady = useMemo(() => mountWhenReady(workspaceRef, controller), [controller]);

  useEffect(() => {
    if (settings !== config.settings) {
      postToExtension({ command: "updateSettings", settings });
    }
  }, [settings, config.settings]);

  const update = (change: Partial<ViewerSettings>): void => {
    setSettings((current) => ({ ...current, ...change }));
  };

  return (
    <StudioWorkspace
      ref={workspaceRef}
      theme={theme}
      customColors={settings.customColors}
      onCustomColorsChange={(customColors) => update({ customColors })}
      locale={settings.locale ?? config.displayLanguage}
      onLocaleChange={(locale) => update({ locale })}
      onOpenFile={(studio) => {
        const tabId = controller.tabIdOf(studio);
        postToExtension({ command: "openFiles", ...(tabId ? { tabId } : {}) });
      }}
      onTabReady={onTabReady}
      onTabClosed={(tab) => controller.handleTabClosed(tab)}
      onActiveStudioChange={(_studio, tab) => controller.handleActiveTab(tab)}
      onError={(error) => bridge.reportError(error)}
      saveFile={bridge.saveFile}
      studioOptions={engines}
    />
  );
}
