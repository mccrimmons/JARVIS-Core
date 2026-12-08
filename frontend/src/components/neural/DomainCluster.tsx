import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { DomainConfig, DomainRuntimeState } from '../../types/neural';
import { getSharedGlowTexture, getSharedParticleTexture } from './glowTexture';

interface DomainClusterProps {
  domain: DomainConfig;
  runtime: DomainRuntimeState;
  neighborActivation: number;
  selected: boolean;
  animationIntensity: number;
  onSelect: () => void;
}

/**
 * Organic neural ganglion cluster embedded in the spherical network.
 * Uses local synaptic sub-nodes, internal dendritic filaments, soft glow halo,
 * and delicate domain-specific holographic arcs rather than isolated solid shapes.
 */
export function DomainCluster({
  domain,
  runtime,
  neighborActivation,
  selected,
  animationIntensity,
  onSelect,
}: DomainClusterProps) {
  const groupRef = useRef<THREE.Group>(null);
  const webGroupRef = useRef<THREE.Group>(null);
  const signatureRef = useRef<THREE.Group>(null);
  const glowRef = useRef<THREE.Sprite>(null);
  const nucleusRef = useRef<THREE.Mesh>(null);

  const glowMap = useMemo(() => getSharedGlowTexture(), []);
  const particleMap = useMemo(() => getSharedParticleTexture(), []);

  // Build organic sub-node constellation + dendritic filament mesh in 2 single draw calls
  const { subNodesGeo, filamentGeo } = useMemo(() => {
    const nodeCount = 26;
    const nodes: THREE.Vector3[] = [];
    const seed = domain.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

    // Direction toward the central Core Hub so sub-nodes stretch subtly inward
    const toCore = new THREE.Vector3(...domain.position).negate().normalize();

    for (let i = 0; i < nodeCount; i++) {
      const u = ((seed * 31 + i * 73) % 100) / 100;
      const v = ((seed * 17 + i * 137) % 100) / 100;
      const w = ((seed * 53 + i * 211) % 100) / 100;

      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const radius = 0.22 + w * 0.52;

      const p = new THREE.Vector3(
        radius * Math.sin(phi) * Math.cos(theta),
        radius * Math.sin(phi) * Math.sin(theta),
        radius * Math.cos(phi)
      );
      // Slight inward neural root pull toward the Core Hub
      if (i % 3 === 0) {
        p.addScaledVector(toCore, 0.28);
      }
      nodes.push(p);
    }

    const posArray = new Float32Array(nodeCount * 3);
    nodes.forEach((p, idx) => {
      posArray[idx * 3] = p.x;
      posArray[idx * 3 + 1] = p.y;
      posArray[idx * 3 + 2] = p.z;
    });
    const nGeo = new THREE.BufferGeometry();
    nGeo.setAttribute('position', new THREE.BufferAttribute(posArray, 3));

    // Connect each sub-node to center and nearest neighbors for organic neural web
    const lineCoords: number[] = [];
    for (let i = 0; i < nodes.length; i++) {
      if (i % 2 === 0) {
        lineCoords.push(0, 0, 0, nodes[i].x, nodes[i].y, nodes[i].z);
      }
      for (let j = i + 1; j < nodes.length; j++) {
        if (nodes[i].distanceTo(nodes[j]) < 0.62) {
          lineCoords.push(
            nodes[i].x,
            nodes[i].y,
            nodes[i].z,
            nodes[j].x,
            nodes[j].y,
            nodes[j].z
          );
        }
      }
    }

    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineCoords, 3));

    return { subNodesGeo: nGeo, filamentGeo: fGeo };
  }, [domain.id, domain.position]);

  // Combined effective glow: sharp contrast between resting dim state and active illumination
  const effectiveAct = Math.min(1, Math.max(0, runtime.activation - 0.14) * 1.15 + neighborActivation * 0.26);
  const isIlluminated = runtime.activation > 0.42;

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const speed = animationIntensity * (1 + effectiveAct * 1.15);

    if (groupRef.current) {
      const phase = domain.position[0] * 0.8 + domain.position[2] * 0.6;
      groupRef.current.position.y =
        domain.position[1] + Math.sin(t * 0.95 + phase) * 0.045 * animationIntensity;
    }
    if (webGroupRef.current) {
      webGroupRef.current.rotation.y += delta * 0.16 * speed;
      webGroupRef.current.rotation.x += delta * 0.07 * speed;
      const scale = 1 + effectiveAct * 0.14 + (selected ? 0.08 : 0);
      webGroupRef.current.scale.setScalar(scale);
    }
    if (signatureRef.current) {
      signatureRef.current.rotation.z -= delta * 0.38 * speed;
      signatureRef.current.rotation.y += delta * 0.2 * speed;
      signatureRef.current.scale.setScalar(1 + effectiveAct * 0.18);
    }
    if (glowRef.current) {
      const glowScale = 1.25 + effectiveAct * 0.95 + (selected ? 0.25 : 0);
      glowRef.current.scale.set(glowScale, glowScale, 1);
    }
    if (nucleusRef.current) {
      const pulse = 1 + Math.sin(t * 3.0 + domain.position[0]) * (0.06 + effectiveAct * 0.08);
      nucleusRef.current.scale.setScalar(pulse * (1 + effectiveAct * 0.25));
    }
  });

  const renderSignatureArcs = () => {
    switch (domain.geometryType) {
      case 'crystal-lattice': // Memory: dual tilted memory-loop rings
        return (
          <>
            <mesh rotation={[Math.PI / 3, 0.3, 0]}>
              <torusGeometry args={[0.48, 0.008, 6, 48]} />
              <meshBasicMaterial
                color={domain.glowColor}
                transparent
                opacity={0.32 + effectiveAct * 0.55}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
            <mesh rotation={[-Math.PI / 3, -0.4, 0]}>
              <torusGeometry args={[0.38, 0.007, 6, 48]} />
              <meshBasicMaterial
                color={domain.color}
                transparent
                opacity={0.28 + effectiveAct * 0.5}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          </>
        );
      case 'wave-sensor': // Perception: concentric sensor arcs
        return (
          <>
            <mesh rotation={[Math.PI / 2.2, 0.2, 0]}>
              <torusGeometry args={[0.44, 0.008, 6, 48, Math.PI * 1.35]} />
              <meshBasicMaterial
                color={domain.glowColor}
                transparent
                opacity={0.35 + effectiveAct * 0.55}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
            <mesh rotation={[Math.PI / 2.2, 0.2, Math.PI]}>
              <torusGeometry args={[0.56, 0.007, 6, 48, Math.PI * 1.1]} />
              <meshBasicMaterial
                color={domain.color}
                transparent
                opacity={0.25 + effectiveAct * 0.5}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          </>
        );
      case 'harmonic-rings': // Communication: harmonic dual emitter rings
        return (
          <>
            <mesh rotation={[0.4, 0.5, 0]}>
              <torusGeometry args={[0.46, 0.008, 6, 48]} />
              <meshBasicMaterial
                color={domain.glowColor}
                transparent
                opacity={0.34 + effectiveAct * 0.55}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
            <mesh rotation={[1.4, -0.4, 0]}>
              <torusGeometry args={[0.32, 0.008, 6, 40]} />
              <meshBasicMaterial
                color="#a5f3fc"
                transparent
                opacity={0.25 + effectiveAct * 0.5}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          </>
        );
      case 'modular-nodes': // Integrations: segmented bridge arcs
        return (
          <>
            <mesh rotation={[Math.PI / 2.4, -0.35, 0]}>
              <torusGeometry args={[0.47, 0.009, 6, 48, Math.PI * 0.85]} />
              <meshBasicMaterial
                color={domain.glowColor}
                transparent
                opacity={0.36 + effectiveAct * 0.55}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
            <mesh rotation={[Math.PI / 2.4, -0.35, Math.PI]}>
              <torusGeometry args={[0.47, 0.009, 6, 48, Math.PI * 0.85]} />
              <meshBasicMaterial
                color={domain.color}
                transparent
                opacity={0.36 + effectiveAct * 0.55}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          </>
        );
      case 'poly-archive': // Knowledge & Research: archival lattice halo
      default:
        return (
          <mesh rotation={[0.55, 0.25, 0]}>
            <torusGeometry args={[0.5, 0.008, 6, 48]} />
            <meshBasicMaterial
              color={selected ? '#fbbf24' : domain.glowColor}
              transparent
              opacity={0.34 + effectiveAct * 0.55}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        );
    }
  };

  return (
    <group
      ref={groupRef}
      position={domain.position}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Soft additive radial cluster aura */}
      <sprite ref={glowRef} scale={[1.45, 1.45, 1]}>
        <spriteMaterial
          map={glowMap}
          color={domain.color}
          transparent
          opacity={0.16 + effectiveAct * 0.68}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </sprite>

      {/* Luminous ganglion nucleus */}
      <mesh ref={nucleusRef}>
        <sphereGeometry args={[0.14, 16, 16]} />
        <meshStandardMaterial
          color="#ffffff"
          emissive={domain.color}
          emissiveIntensity={0.45 + effectiveAct * 2.2}
          roughness={0.2}
          metalness={0.2}
          transparent
          opacity={0.82 + effectiveAct * 0.18}
        />
      </mesh>

      {/* Delicate translucent inner neural mesh */}
      <mesh>
        <icosahedronGeometry args={[0.26, 1]} />
        <meshBasicMaterial
          color={domain.glowColor}
          wireframe
          transparent
          opacity={0.14 + effectiveAct * 0.55}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Organic local sub-nodes & dendritic filament web */}
      <group ref={webGroupRef}>
        <points geometry={subNodesGeo}>
          <pointsMaterial
            size={0.075 + effectiveAct * 0.025}
            map={particleMap}
            color={domain.glowColor}
            transparent
            opacity={0.34 + effectiveAct * 0.64}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            sizeAttenuation
          />
        </points>

        <lineSegments geometry={filamentGeo}>
          <lineBasicMaterial
            color={domain.color}
            transparent
            opacity={0.13 + effectiveAct * 0.66}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </lineSegments>
      </group>

      {/* Domain-specific holographic signature arcs */}
      <group ref={signatureRef}>{renderSignatureArcs()}</group>

      <Html position={[0, -0.78, 0]} center style={{ pointerEvents: 'none' }}>
        <div
          className={`sphere-node-label ${isIlluminated ? 'is-active' : ''} ${selected ? 'is-selected' : ''}`}
          style={{
            borderColor: isIlluminated || selected ? domain.color : 'rgba(56, 189, 248, 0.28)',
          }}
        >
          <span className="dot" style={{ backgroundColor: domain.color }} />
          <span>{domain.name}</span>
        </div>
      </Html>
    </group>
  );
}
