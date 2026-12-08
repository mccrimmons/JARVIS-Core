import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { INTER_DOMAIN_LINKS, NEURAL_DOMAINS } from '../../config/domains';
import { useJarvisStore } from '../../state/useJarvisStore';
import { DomainId } from '../../types/neural';
import { CoreHub } from './CoreHub';
import { DomainCluster } from './DomainCluster';
import { NeuralPathways } from './NeuralPathways';
import { OrbitalRings } from './OrbitalRings';
import { ParticleField } from './ParticleField';

function FpsTelemetry({ onFps }: { onFps: (fps: number) => void }) {
  const framesRef = useRef(0);
  const lastReportRef = useRef(performance.now());

  useFrame(() => {
    framesRef.current += 1;
    const now = performance.now();
    const elapsed = now - lastReportRef.current;
    if (elapsed >= 1000) {
      const fps = Math.round((framesRef.current * 1000) / elapsed);
      onFps(fps);
      framesRef.current = 0;
      lastReportRef.current = now;
    }
  });

  return null;
}

export function NeuralSphereScene() {
  const { state, selectDomain, pingDomain, reportClientFps } = useJarvisStore();
  const { domains, pulses, visualSettings, selectedDomainId } = state;
  const coreRuntime = domains.core;

  // Build adjacency map + active pulse edge set for targeted intelligent highlighting
  const neighborMap = useMemo(() => {
    const map = {} as Record<DomainId, DomainId[]>;
    for (const d of NEURAL_DOMAINS) {
      map[d.id] = [];
    }
    for (const [a, b] of INTER_DOMAIN_LINKS) {
      map[a].push(b);
      map[b].push(a);
    }
    return map;
  }, []);

  const activeEdges = useMemo(() => {
    const set = new Set<string>();
    for (const p of pulses) {
      set.add(`${p.from}-${p.to}`);
    }
    return set;
  }, [pulses]);

  return (
    <div className="neural-canvas-wrap">
      <Canvas
        dpr={[1, visualSettings.maxDpr]}
        camera={{ position: [0, 1.15, 8.9], fov: 43, near: 0.1, far: 60 }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          alpha: true,
        }}
        onPointerMissed={() => selectDomain(null)}
      >
        <color attach="background" args={['#020714']} />
        <fog attach="fog" args={['#020714', 10.5, 25]} />

        <ambientLight intensity={0.42} />
        <pointLight
          position={[0, 0, 0]}
          intensity={2.2 + coreRuntime.activation * 1.8}
          color="#00e5ff"
          distance={15}
        />
        <pointLight position={[6, 6, 6]} intensity={0.65} color="#3b82f6" />
        <pointLight position={[-6, -4, -4]} intensity={0.4} color="#f59e0b" />

        <FpsTelemetry onFps={reportClientFps} />

        <ParticleField
          count={visualSettings.particleCount}
          animationIntensity={visualSettings.animationIntensity}
          domains={domains}
          activeEdges={activeEdges}
        />

        <OrbitalRings
          visible={visualSettings.showOrbitalRings}
          animationIntensity={visualSettings.animationIntensity}
          coreActivation={coreRuntime.activation}
        />

        <NeuralPathways domains={domains} pulses={pulses} />

        {NEURAL_DOMAINS.map((domain) => {
          if (domain.isHub) {
            return (
              <CoreHub
                key={domain.id}
                domain={domain}
                runtime={domains[domain.id]}
                selected={selectedDomainId === domain.id}
                animationIntensity={visualSettings.animationIntensity}
                onSelect={() => pingDomain(domain.id)}
              />
            );
          }

          const neighborActivation = Math.max(
            0,
            ...neighborMap[domain.id].map((nId) => {
              const hasDirectPulse =
                activeEdges.has(`${domain.id}-${nId}`) || activeEdges.has(`${nId}-${domain.id}`);
              if (hasDirectPulse) return 0.75;
              if (nId === 'core') return 0;
              return domains[nId].activation > 0.35 ? domains[nId].activation : 0;
            })
          );

          return (
            <DomainCluster
              key={domain.id}
              domain={domain}
              runtime={domains[domain.id]}
              neighborActivation={neighborActivation}
              selected={selectedDomainId === domain.id}
              animationIntensity={visualSettings.animationIntensity}
              onSelect={() => pingDomain(domain.id)}
            />
          );
        })}

        <OrbitControls
          enablePan={false}
          enableDamping
          dampingFactor={0.055}
          minDistance={5.4}
          maxDistance={13.5}
          autoRotate={visualSettings.autoRotate}
          autoRotateSpeed={0.35 * visualSettings.animationIntensity}
        />
      </Canvas>
    </div>
  );
}
