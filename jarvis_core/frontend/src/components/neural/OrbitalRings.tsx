import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getSharedParticleTexture } from './glowTexture';

interface OrbitalRingsProps {
  visible: boolean;
  animationIntensity: number;
  coreActivation: number;
}

/**
 * Subtle holographic telemetry rings and calibrated azimuth ticks framing the neural sphere.
 */
export function OrbitalRings({ visible, animationIntensity, coreActivation }: OrbitalRingsProps) {
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const ticksRef = useRef<THREE.Points>(null);

  const particleMap = useMemo(() => getSharedParticleTexture(), []);

  const tickGeo = useMemo(() => {
    const count = 96;
    const positions = new Float32Array(count * 3);
    const radius = 3.92;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = 0;
      positions[i * 3 + 2] = Math.sin(angle) * radius;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  useFrame((_, delta) => {
    if (!visible) return;
    const factor = animationIntensity * (1 + coreActivation * 0.28);
    if (ring1Ref.current) {
      ring1Ref.current.rotation.z += delta * 0.065 * factor;
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.z -= delta * 0.048 * factor;
    }
    if (ticksRef.current) {
      ticksRef.current.rotation.y += delta * 0.04 * factor;
    }
  });

  if (!visible) return null;

  return (
    <group>
      {/* Primary equatorial telemetry ring */}
      <mesh ref={ring1Ref} rotation={[Math.PI / 2.25, 0.18, 0]}>
        <torusGeometry args={[3.92, 0.008, 8, 128]} />
        <meshBasicMaterial
          color="#00e5ff"
          transparent
          opacity={0.2 + coreActivation * 0.18}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Secondary subtle amber calibration ring */}
      <mesh ref={ring2Ref} rotation={[-Math.PI / 3.3, 0.42, 0.18]}>
        <torusGeometry args={[4.38, 0.006, 8, 128]} />
        <meshBasicMaterial
          color="#f59e0b"
          transparent
          opacity={0.13 + coreActivation * 0.12}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Fine azimuthal calibration dots */}
      <points ref={ticksRef} geometry={tickGeo} rotation={[0.22, 0, -0.18]}>
        <pointsMaterial
          size={0.055}
          map={particleMap}
          color="#38bdf8"
          transparent
          opacity={0.42 + coreActivation * 0.2}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          sizeAttenuation
        />
      </points>
    </group>
  );
}
