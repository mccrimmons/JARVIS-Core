import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { DomainConfig, DomainRuntimeState } from '../../types/neural';
import { getSharedGlowTexture, getSharedParticleTexture } from './glowTexture';

interface CoreHubProps {
  domain: DomainConfig;
  runtime: DomainRuntimeState;
  selected: boolean;
  animationIntensity: number;
  onSelect: () => void;
}

/**
 * Dominant central Core Intelligence hub:
 * - Pulsating luminous nucleus + dual volumetric corona
 * - Rotating internal crystalline structures
 * - Layered translucent geodesic lattices + synaptic vertex points
 * - Fine radial filaments extending from the nucleus into the surrounding network
 * - Counter-precessing orbital telemetry gimbals
 */
export function CoreHub({
  domain,
  runtime,
  selected,
  animationIntensity,
  onSelect,
}: CoreHubProps) {
  const nucleusRef = useRef<THREE.Mesh>(null);
  const coronaRef = useRef<THREE.Sprite>(null);
  const crystalInnerRef = useRef<THREE.Mesh>(null);
  const crystalWireRef = useRef<THREE.Mesh>(null);
  const innerLatticeRef = useRef<THREE.Mesh>(null);
  const midShellRef = useRef<THREE.Group>(null);
  const outerContainmentRef = useRef<THREE.Mesh>(null);
  const radialFilamentsRef = useRef<THREE.LineSegments>(null);
  const gimbalARef = useRef<THREE.Mesh>(null);
  const gimbalBRef = useRef<THREE.Mesh>(null);
  const gimbalCRef = useRef<THREE.Group>(null);

  const glowMap = useMemo(() => getSharedGlowTexture(), []);
  const particleMap = useMemo(() => getSharedParticleTexture(), []);

  // Unique geodesic vertices for glowing core synapses + radial filaments into the cortex
  const { synapseGeo, radialFilamentGeo } = useMemo(() => {
    const ico = new THREE.IcosahedronGeometry(1.06, 2);
    const posAttr = ico.getAttribute('position');
    const unique = new Map<string, THREE.Vector3>();
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
      if (!unique.has(key)) {
        unique.set(key, new THREE.Vector3(x, y, z));
      }
    }
    ico.dispose();

    const coords = new Float32Array(unique.size * 3);
    const filamentCoords: number[] = [];
    let idx = 0;
    let count = 0;
    unique.forEach((v) => {
      coords[idx++] = v.x;
      coords[idx++] = v.y;
      coords[idx++] = v.z;

      // Extend fine multi-segment connections from nucleus outward into surrounding network
      if (count % 3 === 0) {
        const dir = v.clone().normalize();
        const p0 = dir.clone().multiplyScalar(0.42);
        const p1 = dir
          .clone()
          .multiplyScalar(1.06)
          .add(new THREE.Vector3(Math.sin(count) * 0.08, Math.cos(count) * 0.08, 0));
        const p2 = dir
          .clone()
          .multiplyScalar(1.92)
          .add(new THREE.Vector3(Math.cos(count * 1.7) * 0.14, Math.sin(count * 1.3) * 0.14, 0));

        filamentCoords.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
        filamentCoords.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
      }
      count++;
    });

    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(coords, 3));

    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute('position', new THREE.Float32BufferAttribute(filamentCoords, 3));

    return { synapseGeo: sGeo, radialFilamentGeo: fGeo };
  }, []);

  useFrame((state, delta) => {
    const act = runtime.activation;
    const speed = animationIntensity * (1 + act * 1.15);
    const t = state.clock.elapsedTime;
    const pulse = 1 + Math.sin(t * 2.8 * animationIntensity) * (0.055 + act * 0.075);

    if (nucleusRef.current) {
      nucleusRef.current.scale.setScalar(pulse * (0.95 + act * 0.22));
      nucleusRef.current.rotation.y += delta * 0.45 * speed;
    }
    if (coronaRef.current) {
      const coronaScale = 2.85 + act * 1.35 + Math.sin(t * 2.4) * 0.15;
      coronaRef.current.scale.set(coronaScale, coronaScale, 1);
    }
    if (crystalInnerRef.current) {
      crystalInnerRef.current.rotation.y += delta * 0.62 * speed;
      crystalInnerRef.current.rotation.z -= delta * 0.36 * speed;
      crystalInnerRef.current.scale.setScalar(pulse * (1 + act * 0.12));
    }
    if (crystalWireRef.current) {
      crystalWireRef.current.rotation.x -= delta * 0.42 * speed;
      crystalWireRef.current.rotation.y -= delta * 0.48 * speed;
      crystalWireRef.current.scale.setScalar(1 + act * 0.12);
    }
    if (innerLatticeRef.current) {
      innerLatticeRef.current.rotation.y -= delta * 0.34 * speed;
      innerLatticeRef.current.rotation.x += delta * 0.18 * speed;
      innerLatticeRef.current.scale.setScalar(1 + act * 0.09);
    }
    if (midShellRef.current) {
      midShellRef.current.rotation.y += delta * 0.2 * speed;
      midShellRef.current.rotation.z -= delta * 0.1 * speed;
      midShellRef.current.scale.setScalar(1 + act * 0.11);
    }
    if (outerContainmentRef.current) {
      outerContainmentRef.current.rotation.y -= delta * 0.12 * speed;
      outerContainmentRef.current.rotation.x -= delta * 0.08 * speed;
      outerContainmentRef.current.scale.setScalar(1 + act * 0.08);
    }
    if (radialFilamentsRef.current) {
      radialFilamentsRef.current.rotation.y += delta * 0.16 * speed;
      radialFilamentsRef.current.rotation.x = Math.sin(t * 0.45) * 0.08;
    }
    if (gimbalARef.current) {
      gimbalARef.current.rotation.z += delta * 0.4 * speed;
    }
    if (gimbalBRef.current) {
      gimbalBRef.current.rotation.z -= delta * 0.3 * speed;
    }
    if (gimbalCRef.current) {
      gimbalCRef.current.rotation.y += delta * 0.26 * speed;
    }
  });

  const act = runtime.activation;
  const processBoost = Math.max(0, act - 0.24);

  return (
    <group
      position={domain.position}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Volumetric holographic corona */}
      <sprite ref={coronaRef} scale={[3.0, 3.0, 1]}>
        <spriteMaterial
          map={glowMap}
          color={domain.color}
          transparent
          opacity={0.44 + processBoost * 0.48}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </sprite>

      {/* Pulsating central nucleus */}
      <mesh ref={nucleusRef}>
        <sphereGeometry args={[0.4, 24, 24]} />
        <meshStandardMaterial
          color="#cffafe"
          emissive={domain.color}
          emissiveIntensity={1.35 + processBoost * 2.1}
          roughness={0.12}
          metalness={0.2}
          transparent
          opacity={0.96}
        />
      </mesh>

      {/* Rotating internal crystalline octahedron & counter-spinning prism frame */}
      <mesh ref={crystalInnerRef}>
        <octahedronGeometry args={[0.58, 0]} />
        <meshPhysicalMaterial
          color="#67e8f9"
          emissive={domain.color}
          emissiveIntensity={0.45 + processBoost * 0.95}
          roughness={0.1}
          metalness={0.15}
          transparent
          opacity={0.2 + processBoost * 0.18}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <mesh ref={crystalWireRef}>
        <octahedronGeometry args={[0.76, 0]} />
        <meshBasicMaterial
          color="#a5f3fc"
          wireframe
          transparent
          opacity={0.38 + processBoost * 0.48}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Fine radial connections extending from the nucleus into the surrounding network */}
      <lineSegments ref={radialFilamentsRef} geometry={radialFilamentGeo}>
        <lineBasicMaterial
          color={domain.glowColor}
          transparent
          opacity={0.22 + processBoost * 0.56}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </lineSegments>

      {/* Layer 1: Inner holographic icosahedral core */}
      <mesh ref={innerLatticeRef}>
        <icosahedronGeometry args={[0.88, 1]} />
        <meshBasicMaterial
          color={domain.glowColor}
          wireframe
          transparent
          opacity={0.34 + processBoost * 0.46}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Layer 2: Mid geodesic synaptic shell + vertex points */}
      <group ref={midShellRef}>
        <mesh>
          <icosahedronGeometry args={[1.06, 2]} />
          <meshBasicMaterial
            color="#38bdf8"
            wireframe
            transparent
            opacity={0.18 + processBoost * 0.34}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <points geometry={synapseGeo}>
          <pointsMaterial
            size={0.085 + processBoost * 0.025}
            map={particleMap}
            color="#a5f3fc"
            transparent
            opacity={0.58 + processBoost * 0.4}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            sizeAttenuation
          />
        </points>
      </group>

      {/* Layer 3: Outer translucent containment shell */}
      <mesh ref={outerContainmentRef}>
        <icosahedronGeometry args={[1.38, 1]} />
        <meshPhysicalMaterial
          color="#0ea5e9"
          emissive={domain.color}
          emissiveIntensity={0.15 + processBoost * 0.4}
          roughness={0.12}
          metalness={0.1}
          transparent
          opacity={0.1 + processBoost * 0.1}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Subtle Core Orbital Structures */}
      <mesh ref={gimbalARef} rotation={[Math.PI / 2.15, 0.25, 0]}>
        <torusGeometry args={[1.5, 0.012, 8, 96]} />
        <meshBasicMaterial
          color={selected ? '#fbbf24' : domain.color}
          transparent
          opacity={0.44 + processBoost * 0.46}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      <mesh ref={gimbalBRef} rotation={[-Math.PI / 3.2, 0.45, 0.3]}>
        <torusGeometry args={[1.68, 0.008, 8, 96]} />
        <meshBasicMaterial
          color="#38bdf8"
          transparent
          opacity={0.26 + processBoost * 0.34}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      <group ref={gimbalCRef} rotation={[0.38, 0, Math.PI / 4]}>
        <mesh>
          <torusGeometry args={[1.84, 0.006, 8, 96]} />
          <meshBasicMaterial
            color="#f59e0b"
            transparent
            opacity={0.18 + processBoost * 0.26}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[1.84, 0, 0]}>
          <sphereGeometry args={[0.04, 8, 8]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.78} blending={THREE.AdditiveBlending} />
        </mesh>
        <mesh position={[-1.84, 0, 0]}>
          <sphereGeometry args={[0.04, 8, 8]} />
          <meshBasicMaterial color="#00e5ff" transparent opacity={0.85} blending={THREE.AdditiveBlending} />
        </mesh>
      </group>

      <Html position={[0, -1.75, 0]} center style={{ pointerEvents: 'none' }}>
        <div
          className={`sphere-node-label ${act > 0.42 ? 'is-active' : ''} ${selected ? 'is-selected' : ''}`}
          style={{ borderColor: domain.color }}
        >
          <span className="dot" style={{ backgroundColor: domain.color }} />
          <span>{domain.name}</span>
        </div>
      </Html>
    </group>
  );
}
