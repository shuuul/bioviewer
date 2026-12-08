import { useEffect, useMemo, useRef, useState } from "react";
import { StudioWorkspace } from "@molstudio/react";
import type { StudioWorkspaceHandle, WorkspaceTabSpec } from "@molstudio/react";
import type { MolStudio } from "@molstudio/core";
import type { ViewerSettings, WebviewConfig } from "../shared/webviewProtocol";
import { useVsCodeTheme } from "./hooks/useVsCodeTheme";
import { postToExtension, type ExtensionBridge } from "./services/extensionBridge";
import type { StudioEngineAssets } from "./services/studioEngines";
import { WorkspaceController } from "./services/workspaceController";

/**
 * Mounts the controller once the initial tab's viewer reports ready. The ref is read inside
 * the event callback — never during render — so the rule against render-time ref access does
 * not apply here.
 */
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
  // oxlint-disable-next-line react/refs -- mountWhenReady reads the ref inside the tab-ready callback, not during render
  const onTabReady = useMemo(() => mountWhenReady(workspaceRef, controller), [controller]);

  useEffect(() => {
    if (settings !== config.settings) {
      postToExtension({ command: "updateSettings", settings });
    }
  }, [settings, config.settings]);

  const update = (change: Partial<ViewerSettings>): void => {
    setSettings((current) => ({ ...current, ...change }));
  };

  const fileProvider = useMemo(
    () =>
      bridge.createFileProvider(config.remoteName ? `Remote (${config.remoteName})` : "Workspace"),
    [bridge, config.remoteName],
  );

  return (
    <StudioWorkspace
      ref={workspaceRef}
      theme={theme}
      customColors={settings.customColors}
      onCustomColorsChange={(customColors) => update({ customColors })}
      locale={settings.locale ?? config.displayLanguage}
      onLocaleChange={(locale) => update({ locale })}
      fileProvider={fileProvider}
      onTabReady={onTabReady}
      onTabClosed={(tab) => controller.handleTabClosed(tab)}
      onActiveStudioChange={(_studio, tab) => controller.handleActiveTab(tab)}
      onError={(error) => bridge.reportError(error)}
      saveFile={bridge.saveFile}
      studioOptions={engines}
    />
  );
}
