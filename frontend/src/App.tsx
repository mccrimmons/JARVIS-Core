import { ActivityTimelinePanel } from './components/hud/ActivityTimelinePanel';
import { ConversationPanel } from './components/hud/ConversationPanel';
import { DomainHealthPanel } from './components/hud/DomainHealthPanel';
import { NeuralSequencePanel } from './components/hud/NeuralSequencePanel';
import { TopStatusBar } from './components/hud/TopStatusBar';
import { NeuralSphereScene } from './components/neural/NeuralSphereScene';
import { SetupWizard } from './components/hud/SetupWizard';
import { JarvisProvider, useJarvisStore } from './state/useJarvisStore';

function JarvisControlCentre() {
  const { state } = useJarvisStore();

  return (
    <div className="jarvis-shell">
      <NeuralSphereScene />
      {state.visualSettings.showScanlines && (
        <div className="jarvis-scanlines" aria-hidden="true" />
      )}
      <TopStatusBar />
      <main className="hud-workspace">
        <div className="hud-column-left">
          <DomainHealthPanel />
          <NeuralSequencePanel />
        </div>
        <div className="hud-center-stage">
          <div className="sphere-hud-hint">
            Drag to orbit · Scroll to zoom · Click any cluster to pulse
          </div>
        </div>
        <div className="hud-column-right">
          <ConversationPanel />
          <ActivityTimelinePanel />
        </div>
      </main>
      <SetupWizard />
    </div>
  );
}

export function App() {
  return (
    <JarvisProvider>
      <JarvisControlCentre />
    </JarvisProvider>
  );
}

export default App;
