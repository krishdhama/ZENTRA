/* c:\Users\hp\Desktop\Zentra\components\HeroCandleScene.tsx */
"use client";

import React, { useRef, useMemo } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";

// Ease-out cubic
function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

// Individual animated candle
const HeroCandle = ({
  index,
  xPos,
  finalY,
  isUp,
  height,
  delayMs,
}: {
  index: number;
  xPos: number;
  finalY: number;
  isUp: boolean;
  height: number;
  delayMs: number;
}) => {
  const meshRef = useRef<THREE.Group>(null);
  const materialRef = useRef<THREE.MeshStandardMaterial>(null);
  const color = isUp ? "#00C896" : "#FF3B5C";
  const bodyHeight = height;
  const wickHeight = height * 1.6;

  // Loop timing constants
  const riseTime = 0.8;       // 800ms to rise up
  const holdTime = 3.0;       // hold visible for 3s
  const sinkTime = 0.6;       // 600ms to sink down
  const pauseTime = 1.0;      // 1s pause before next cycle
  const totalCycle = riseTime + holdTime + sinkTime + pauseTime;
  const maxDelay = 17 * 120 / 1000; // max stagger offset across 18 candles
  const fullCycle = totalCycle + maxDelay; // total cycle including stagger

  useFrame((state) => {
    if (!meshRef.current || !materialRef.current) return;

    const elapsed = state.clock.elapsedTime;
    const delayS = delayMs / 1000;

    // Where are we in the current loop cycle?
    const cycleTime = elapsed % fullCycle;
    const localTime = cycleTime - delayS; // account for stagger

    let scale = 0;
    let posY = -5;

    if (localTime < 0) {
      // Waiting for stagger — stay hidden
      scale = 0;
      posY = -5;
    } else if (localTime < riseTime) {
      // Phase 1: Rising up
      const progress = localTime / riseTime;
      const eased = easeOutCubic(progress);
      scale = eased;
      posY = THREE.MathUtils.lerp(-5, finalY, eased);
    } else if (localTime < riseTime + holdTime) {
      // Phase 2: Holding at full size
      scale = 1;
      posY = finalY;
    } else if (localTime < riseTime + holdTime + sinkTime) {
      // Phase 3: Sinking back down
      const sinkProgress = (localTime - riseTime - holdTime) / sinkTime;
      const eased = easeOutCubic(sinkProgress);
      scale = 1 - eased;
      posY = THREE.MathUtils.lerp(finalY, -5, eased);
    } else {
      // Phase 4: Paused — stay hidden
      scale = 0;
      posY = -5;
    }

    meshRef.current.scale.y = Math.max(0.001, scale); // avoid zero scale
    meshRef.current.position.y = posY;

    // Material emissive pulse (continues forever)
    const pulse =
      0.2 + (Math.sin(elapsed * 2 + index) * 0.5 + 0.5) * 0.4;
    materialRef.current.emissiveIntensity = pulse;
  });

  return (
    <group ref={meshRef} position={[xPos, -5, 0]} scale={[1, 0, 1]}>
      {/* Wick */}
      <mesh position={[0, 0, 0]}>
        <cylinderGeometry args={[0.05, 0.05, wickHeight, 8]} />
        <meshStandardMaterial color={color} roughness={0.15} metalness={0.8} />
      </mesh>

      {/* Body */}
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[0.5, bodyHeight, 0.5]} />
        <meshStandardMaterial
          ref={materialRef}
          color={color}
          emissive={color}
          emissiveIntensity={0.2}
          roughness={0.15}
          metalness={0.8}
        />
      </mesh>
    </group>
  );
};

// Particles flowing upward behind the chart
const DataFlowParticles = () => {
  const count = 200;
  const meshRef = useRef<THREE.Points>(null);
  const positions = useMemo(() => {
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 24; // x: -12 to 12
      pos[i * 3 + 1] = Math.random() * 13 - 5; // y: -5 to 8
      pos[i * 3 + 2] = -Math.random() * 6 - 2; // z: -8 to -2
    }
    return pos;
  }, []);

  useFrame(() => {
    if (!meshRef.current) return;
    const posAttr = meshRef.current.geometry.attributes.position;
    const posArray = posAttr.array as Float32Array;

    for (let i = 0; i < count; i++) {
      posArray[i * 3 + 1] += 0.003;
      if (posArray[i * 3 + 1] > 8) {
        posArray[i * 3 + 1] = -5;
        posArray[i * 3] = (Math.random() - 0.5) * 24;
      }
    }
    posAttr.needsUpdate = true;
  });

  return (
    <points ref={meshRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial size={0.04} color="#ffffff" transparent opacity={0.6} sizeAttenuation depthWrite={false} />
    </points>
  );
};

// Main Scene Holder
const SceneContent = () => {
  const groupRef = useRef<THREE.Group>(null);

  // Pre-defined realistic-looking price array for height variety
  const priceHeights = useMemo(
    () => [2.0, 1.4, 2.8, 1.0, 3.2, 2.4, 1.6, 3.5, 1.2, 2.6, 1.8, 3.0, 0.9, 2.2, 3.4, 1.5, 2.8, 1.1],
    []
  );

  // Create 18 candles using alternating probability logic
  const candlesData = useMemo(() => {
    const numCandles = 18;
    const spacing = 1.2;
    const startX = -(numCandles * spacing) / 2 + spacing / 2;

    const data = [];
    let upStreak = 0;
    let downStreak = 0;

    // Fixed color pattern for consistency (60% green, max 3 in a row)
    const pattern = [true, true, false, true, false, true, true, true, false, false, true, false, true, true, false, true, true, false];

    for (let i = 0; i < numCandles; i++) {
      let isUp = pattern[i];

      // Safety: prevent more than 3 of same color
      if (upStreak >= 3) isUp = false;
      if (downStreak >= 3) isUp = true;

      if (isUp) { upStreak++; downStreak = 0; }
      else { downStreak++; upStreak = 0; }

      const height = priceHeights[i];

      // Gentle arc — pushed down at edges but much less aggressively
      const xObj = startX + i * spacing;
      const arcOffset = -Math.pow(xObj * 0.06, 2);

      // Final resting Y — candles sit at their arc position, centered around 0
      const finalY = arcOffset + height * 0.5;

      data.push({ x: xObj, isUp, height, finalY });
    }
    return data;
  }, [priceHeights]);

  useFrame((state) => {
    if (groupRef.current) {
      // Cinematic breathing animation (gentle float, never stops)
      groupRef.current.position.y = Math.sin(state.clock.elapsedTime * 0.4) * 0.3;
      // Cinematic camera drift
      state.camera.position.x = Math.sin(state.clock.elapsedTime * 0.08) * 1.5;
      state.camera.lookAt(0, 1, 0);
    }
  });

  return (
    <>
      <ambientLight intensity={0.3} color="#0A0A15" />
      <pointLight position={[5, 10, 8]} color="#00C896" intensity={2.0} />
      <pointLight position={[-5, 5, 8]} color="#7B6EF6" intensity={1.0} />

      <group ref={groupRef}>
        <DataFlowParticles />
        {candlesData.map((c, i) => (
          <HeroCandle
            key={i}
            index={i}
            xPos={c.x}
            finalY={c.finalY}
            isUp={c.isUp}
            height={c.height}
            delayMs={i * 120}
          />
        ))}
      </group>
    </>
  );
};

export default function HeroCandleScene() {
  return (
    <div
      style={{
        position: "absolute",
        right: "5%",
        top: "50%",
        transform: "translateY(-50%)",
        width: "45%",
        height: "70vh",
        pointerEvents: "none",
        zIndex: 10,
      }}
    >
      <Canvas camera={{ position: [0, 2, 18], fov: 45 }} dpr={[1, 1.5]}>
        <SceneContent />
      </Canvas>
    </div>
  );
}
