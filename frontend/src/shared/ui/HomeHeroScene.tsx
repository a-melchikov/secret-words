import { useEffect, useRef, useState } from 'react';

type ThreeModule = typeof import('three');
type ThreeObject = import('three').Object3D;
type ThreeMaterial = import('three').Material;
type ThreeMeshStandardMaterial = import('three').MeshStandardMaterial;

type CardTone = 'red' | 'blue' | 'neutral' | 'blank';

const CARD_TONES: CardTone[] = [
  'blank',
  'blue',
  'blank',
  'neutral',
  'red',
  'blank',
  'neutral',
  'blank',
  'blue',
  'blank',
  'red',
  'blank',
  'neutral',
  'blank',
  'blank',
  'blank',
  'blue',
  'blank',
  'red',
  'neutral',
  'blank',
  'blank',
  'blue',
  'blank',
  'blank'
];

const CARD_COLORS: Record<CardTone, string> = {
  blank: '#f8fbfd',
  blue: '#6e9bf2',
  neutral: '#d8dee8',
  red: '#f07a7e'
};

const TOKEN_COLORS = ['#2f6fed', '#2f6fed', '#e5484d', '#e5484d', '#0f766e'];

export function HomeHeroScene(): JSX.Element {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hasWebGlError, setHasWebGlError] = useState(false);

  useEffect(() => {
    const container = mountRef.current;

    if (!container) {
      return;
    }

    let isEffectActive = true;
    let cleanupScene: (() => void) | null = null;

    void import('three')
      .then((THREE) => {
        if (!isEffectActive) {
          return;
        }

        cleanupScene = setupHeroScene(THREE, container, () => setHasWebGlError(true));
      })
      .catch(() => {
        if (isEffectActive) {
          setHasWebGlError(true);
        }
      });

    return () => {
      isEffectActive = false;
      cleanupScene?.();
    };
  }, []);

  return (
    <div className={`home-hero-scene ${hasWebGlError ? 'home-hero-scene-fallback' : ''}`} aria-hidden="true">
      <div className="home-hero-scene-canvas" ref={mountRef} />
      {hasWebGlError && <div className="home-hero-fallback-board" />}
    </div>
  );
}

function setupHeroScene(THREE: ThreeModule, container: HTMLDivElement, onWebGlError: () => void): () => void {
  let renderer: import('three').WebGLRenderer;

  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  } catch {
    onWebGlError();
    return () => undefined;
  }

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  const boardGroup = new THREE.Group();
  const floatItems: ThreeObject[] = [];
  const baseYPositions = new WeakMap<ThreeObject, number>();
  const materialsToDispose = new Set<ThreeMaterial>();
  const geometriesToDispose = new Set<import('three').BufferGeometry>();
  const clock = new THREE.Clock();
  let frameId = 0;
  let isDisposed = false;

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  renderer.domElement.setAttribute('tabindex', '-1');
  renderer.domElement.className = 'home-hero-canvas';
  container.appendChild(renderer.domElement);

  camera.position.set(0.1, 5.9, 8.6);
  camera.lookAt(0.18, 0, -0.18);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9e4ec, 2.4));

  const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(-3.8, 6.2, 4.4);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x8ab6ff, 1.1);
  rimLight.position.set(4.6, 3.4, -2.2);
  scene.add(rimLight);

  const tableGeometry = new THREE.PlaneGeometry(8.8, 6.2);
  const tableMaterial = new THREE.MeshStandardMaterial({
    color: '#eef4f8',
    roughness: 0.82,
    metalness: 0.02,
    transparent: true,
    opacity: 0.55
  });
  const table = new THREE.Mesh(tableGeometry, tableMaterial);
  table.rotation.x = -Math.PI / 2;
  table.position.y = -0.08;
  boardGroup.add(table);
  geometriesToDispose.add(tableGeometry);
  materialsToDispose.add(tableMaterial);

  const cardGeometry = createRoundedCardGeometry(THREE);
  const cardMaterials = new Map<CardTone, ThreeMeshStandardMaterial>();
  geometriesToDispose.add(cardGeometry);

  for (const tone of Object.keys(CARD_COLORS) as CardTone[]) {
    const material = new THREE.MeshStandardMaterial({
      color: CARD_COLORS[tone],
      roughness: 0.58,
      metalness: 0.02,
      emissive: tone === 'blank' ? '#ffffff' : CARD_COLORS[tone],
      emissiveIntensity: tone === 'blank' ? 0.035 : 0.018
    });
    cardMaterials.set(tone, material);
    materialsToDispose.add(material);
  }

  CARD_TONES.forEach((tone, index) => {
    const row = Math.floor(index / 5);
    const col = index % 5;
    const card = new THREE.Mesh(cardGeometry, cardMaterials.get(tone));
    card.position.set((col - 2) * 0.88, 0.02 + (index % 3) * 0.008, (row - 2) * 0.62);
    card.rotation.y = ((row + col) % 2 === 0 ? 1 : -1) * 0.018;
    boardGroup.add(card);
    floatItems.push(card);
    baseYPositions.set(card, card.position.y);
  });

  const tokenGeometry = new THREE.CylinderGeometry(0.18, 0.18, 0.08, 36);
  geometriesToDispose.add(tokenGeometry);
  const tokenPositions: Array<[number, number, number]> = [
    [-2.3, 0.08, -1.8],
    [2.35, 0.08, -1.46],
    [-1.82, 0.08, 1.76],
    [2.1, 0.08, 1.56],
    [0.08, 0.08, -2.08]
  ];

  tokenPositions.forEach((position, index) => {
    const tokenMaterial = new THREE.MeshStandardMaterial({
      color: TOKEN_COLORS[index],
      roughness: 0.42,
      metalness: 0.08,
      emissive: TOKEN_COLORS[index],
      emissiveIntensity: 0.05
    });
    const token = new THREE.Mesh(tokenGeometry, tokenMaterial);
    token.position.set(...position);
    boardGroup.add(token);
    floatItems.push(token);
    baseYPositions.set(token, token.position.y);
    materialsToDispose.add(tokenMaterial);
  });

  boardGroup.rotation.set(-0.08, -0.43, 0.04);
  boardGroup.position.set(0.2, -0.18, 0.02);
  boardGroup.scale.setScalar(0.92);
  scene.add(boardGroup);

  function resize(): void {
    const rect = container.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    renderer.setPixelRatio(getHeroScenePixelRatio(width, height));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }

  function animate(): void {
    if (isDisposed) {
      return;
    }

    const elapsed = clock.getElapsedTime();
    boardGroup.rotation.y = -0.45 + Math.sin(elapsed * 0.28) * 0.035;
    boardGroup.rotation.z = 0.04 + Math.sin(elapsed * 0.22) * 0.012;

    floatItems.forEach((item, index) => {
      item.position.y = (baseYPositions.get(item) ?? item.position.y) + Math.sin(elapsed * 0.9 + index * 0.7) * 0.018;
    });

    renderer.render(scene, camera);
    frameId = window.requestAnimationFrame(animate);
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  window.addEventListener('resize', resize);
  resize();

  if (!reduceMotion) {
    frameId = window.requestAnimationFrame(animate);
  }

  return () => {
    isDisposed = true;
    resizeObserver.disconnect();
    window.removeEventListener('resize', resize);

    if (frameId) {
      window.cancelAnimationFrame(frameId);
    }

    for (const geometry of geometriesToDispose) {
      geometry.dispose();
    }

    for (const material of materialsToDispose) {
      material.dispose();
    }

    renderer.dispose();
    renderer.domElement.remove();
  };
}

function getHeroScenePixelRatio(width: number, height: number): number {
  const devicePixelRatio = window.devicePixelRatio || 1;
  const minPixelRatio = 1.75;
  const maxPixelRatio = 2.5;
  const maxDrawingBufferPixels = 4_000_000;
  const cssPixels = Math.max(1, width * height);
  const bufferLimitedPixelRatio = Math.sqrt(maxDrawingBufferPixels / cssPixels);
  const targetPixelRatio = Math.max(devicePixelRatio, minPixelRatio);

  return Math.max(1, Math.min(targetPixelRatio, maxPixelRatio, bufferLimitedPixelRatio));
}

function createRoundedCardGeometry(THREE: ThreeModule): import('three').ExtrudeGeometry {
  const width = 0.72;
  const height = 0.46;
  const radius = 0.075;
  const x = -width / 2;
  const y = -height / 2;
  const shape = new THREE.Shape();

  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: 0.012,
    bevelThickness: 0.012,
    curveSegments: 8
  });
  geometry.center();
  geometry.rotateX(-Math.PI / 2);

  return geometry;
}
