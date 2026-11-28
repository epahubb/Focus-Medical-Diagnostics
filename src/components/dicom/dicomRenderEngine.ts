export type RenderPlane = 'axial' | 'coronal' | 'sagittal' | 'oblique';
export type ProjectionMode = 'standard' | 'mip' | 'minip' | 'aip' | '3d_vr';

export interface SegmentationRegion {
  id: string;
  name: string;
  color: string;
  shape: 'ellipse' | 'contour';
  x: number;
  y: number;
  rx: number;
  ry: number;
  visible: boolean;
  areaCm2: number;
  volumeCm3: number;
}

export interface FusionConfig {
  enabled: boolean;
  opacity: number; // 0 to 1
  modalityLabel: 'PET' | 'MRI T2' | 'CT Bone';
}

export interface DopplerConfig {
  colorDoppler: boolean;
  spectralWaveform: boolean;
  psv: number; // cm/s
  edv: number; // cm/s
  tamax: number; // cm/s
}

export interface RoiPixelStats {
  areaCm2: number;
  circumferenceCm: number;
  volumeCm3: number;
  meanHu: number;
  minHu: number;
  maxHu: number;
  sdHu: number;
}

export function drawAnatomicalSlice(
  ctx: CanvasRenderingContext2D,
  preset: string,
  sliceIdx: number,
  totalSlices: number,
  isInverted: boolean,
  ww: number,
  wl: number,
  plane: RenderPlane = 'axial',
  uploadedImg?: HTMLImageElement | null,
  options?: {
    projectionMode?: ProjectionMode;
    obliqueAngleDeg?: number;
    vrRotation?: { yaw: number; pitch: number };
    fusion?: FusionConfig;
    segmentations?: SegmentationRegion[];
    doppler?: DopplerConfig;
  }
) {
  const proj = options?.projectionMode || 'standard';
  const obliqueDeg = options?.obliqueAngleDeg || 0;
  const strokeColor = isInverted ? 'rgba(15, 23, 42, 0.85)' : 'rgba(241, 245, 249, 0.9)';
  const fillColor = isInverted ? 'rgba(30, 41, 59, 0.16)' : 'rgba(226, 232, 240, 0.14)';
  const denseBoneColor = isInverted ? 'rgba(15, 23, 42, 0.95)' : 'rgba(255, 255, 255, 0.95)';

  // WW/WL contrast modulation
  const contrastFactor = Math.max(0.45, Math.min(1.65, 900 / Math.max(ww, 60)));
  const levelShift = Math.max(-0.25, Math.min(0.25, (wl - 40) / 2400));
  ctx.globalAlpha = Math.min(1, Math.max(0.35, 0.88 * contrastFactor + levelShift * 0.2));

  // Interactive 3D Volume Rendering Simulation
  if (proj === '3d_vr') {
    const yaw = ((options?.vrRotation?.yaw ?? 25) * Math.PI) / 180;
    const pitch = ((options?.vrRotation?.pitch ?? 12) * Math.PI) / 180;
    const scaleX = Math.cos(yaw);
    const skewY = Math.sin(yaw) * 0.35;
    const scaleY = Math.cos(pitch);

    ctx.save();
    ctx.globalAlpha = 1;
    // Ambient volumetric halo
    const grad = ctx.createRadialGradient(0, 0, 20, 0, 0, 195);
    grad.addColorStop(0, isInverted ? 'rgba(100,116,139,0.22)' : 'rgba(56,189,248,0.20)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 195, 0, Math.PI * 2);
    ctx.fill();

    // 3D rotated anatomical bone/vascular surface wireframe & shaded volume
    ctx.transform(Math.max(0.35, Math.abs(scaleX)), skewY, 0, Math.max(0.45, Math.abs(scaleY)), 0, 0);
    if (preset === 'brain_ct') {
      // 3D Cranial + Circle of Willis vascular tree
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 130, 150, 0, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = -3; i <= 3; i++) {
        ctx.strokeStyle = i === 0 ? '#f87171' : 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = i === 0 ? 3 : 1.5;
        ctx.beginPath();
        ctx.ellipse(i * 10 * Math.sin(yaw), 0, 125 - Math.abs(i) * 14, 145, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Circle of Willis 3D branching vessels
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, 95);
      ctx.lineTo(0, 15);
      ctx.lineTo(-42, -32);
      ctx.moveTo(0, 15);
      ctx.lineTo(42, -32);
      ctx.moveTo(-42, -32);
      ctx.quadraticCurveTo(0, -68, 42, -32);
      ctx.stroke();
    } else {
      // 3D Spine & Ribcage Shaded Surface Rendering
      const depthShift = Math.sin(yaw) * 32;
      for (let i = -4; i <= 4; i++) {
        const y = i * 32;
        const bodyGrad = ctx.createLinearGradient(-40 + depthShift, y, 40 + depthShift, y + 22);
        bodyGrad.addColorStop(0, '#94a3b8');
        bodyGrad.addColorStop(0.5, '#f8fafc');
        bodyGrad.addColorStop(1, '#475569');
        ctx.fillStyle = bodyGrad;
        ctx.fillRect(-34 + depthShift * 0.4, y - 10, 68, 22);
        ctx.strokeStyle = 'rgba(15,23,42,0.5)';
        ctx.lineWidth = 1;
        ctx.strokeRect(-34 + depthShift * 0.4, y - 10, 68, 22);

        // 3D Ribs / Transverse arches
        if (preset === 'chest_xray' || preset === 'abdomen_us') {
          ctx.strokeStyle = 'rgba(226,232,240,0.48)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.ellipse(0, y, 130, 26, Math.sin(yaw) * 0.25, 0, Math.PI);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  } else if (preset === 'uploaded_image' && uploadedImg && uploadedImg.complete && uploadedImg.naturalWidth > 0) {
    const scale = Math.min(520 / uploadedImg.naturalWidth, 380 / uploadedImg.naturalHeight);
    const dw = uploadedImg.naturalWidth * scale;
    const dh = uploadedImg.naturalHeight * scale;
    ctx.globalAlpha = 1;
    ctx.drawImage(uploadedImg, -dw / 2, -dh / 2, dw, dh);
    if (isInverted) {
      ctx.globalCompositeOperation = 'difference';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-dw / 2, -dh / 2, dw, dh);
      ctx.globalCompositeOperation = 'source-over';
    }
  } else if (plane === 'coronal' || plane === 'sagittal' || plane === 'oblique') {
    ctx.save();
    if (plane === 'oblique') {
      ctx.rotate((obliqueDeg * Math.PI) / 180);
    }
    const isBrain = preset === 'brain_ct';
    ctx.fillStyle = isInverted ? '#e2e8f0' : '#0f172a';
    ctx.strokeStyle = denseBoneColor;
    ctx.lineWidth = 8;

    if (isBrain) {
      ctx.beginPath();
      if (plane === 'coronal') {
        ctx.ellipse(0, -10, 130, 145, 0, 0, Math.PI * 2);
      } else {
        ctx.ellipse(-10, -10, 155, 135, 0, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isInverted ? '#cbd5e1' : '#1e293b';
      ctx.beginPath();
      if (plane === 'coronal') {
        ctx.ellipse(0, -10, 120, 135, 0, 0, Math.PI * 2);
      } else {
        ctx.ellipse(-10, -10, 144, 124, 0, 0, Math.PI * 2);
      }
      ctx.fill();

      ctx.fillStyle = isInverted ? '#ffffff' : '#020617';
      if (plane === 'coronal') {
        ctx.beginPath();
        ctx.ellipse(-20, -25, 14, 24, 0.3, 0, Math.PI * 2);
        ctx.ellipse(20, -25, 14, 24, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(-8, 35, 16, 85);
      } else {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(-5, -15, 58, Math.PI * 1.15, Math.PI * 1.95);
        ctx.stroke();
        ctx.fillStyle = isInverted ? '#94a3b8' : '#334155';
        ctx.beginPath();
        ctx.ellipse(45, 55, 42, 34, 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = isInverted ? '#e2e8f0' : '#0b1220';
      ctx.fillRect(-130, -170, 260, 340);
      for (let i = -3; i <= 3; i++) {
        const y = i * 44;
        ctx.fillStyle = isInverted ? '#64748b' : '#cbd5e1';
        ctx.fillRect(plane === 'sagittal' ? -45 : -32, y - 14, plane === 'sagittal' ? 56 : 64, 30);
        ctx.fillStyle = isInverted ? '#ffffff' : '#38bdf8';
        ctx.globalAlpha = 0.45;
        ctx.fillRect(plane === 'sagittal' ? -43 : -30, y + 18, plane === 'sagittal' ? 52 : 60, 9);
        ctx.globalAlpha = 0.9;
      }
      ctx.fillStyle = isInverted ? '#475569' : '#e2e8f0';
      ctx.fillRect(plane === 'sagittal' ? 18 : -8, -160, 16, 320);
    }
    ctx.restore();
  } else if (preset === 'chest_xray') {
    ctx.beginPath();
    ctx.ellipse(0, 10, 150, 170, 0, 0, Math.PI * 2);
    ctx.fillStyle = isInverted ? '#e2e8f0' : '#090d16';
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(-65, 0, 52, 125, -0.08, 0, Math.PI * 2);
    ctx.fillStyle = isInverted ? '#ffffff' : '#04070d';
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(65, 0, 50, 125, 0.08, 0, Math.PI * 2);
    ctx.fillStyle = isInverted ? '#ffffff' : '#04070d';
    ctx.fill();

    ctx.fillStyle = denseBoneColor;
    for (let y = -140; y <= 140; y += 22) {
      ctx.fillRect(-12, y, 24, 16);
    }

    ctx.strokeStyle = denseBoneColor;
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-130, -110);
    ctx.quadraticCurveTo(-60, -125, -16, -115);
    ctx.moveTo(130, -110);
    ctx.quadraticCurveTo(60, -125, 16, -115);
    ctx.stroke();

    ctx.strokeStyle = fillColor;
    ctx.lineWidth = 6;
    for (let r = 1; r <= 8; r++) {
      const yPos = -90 + r * 28;
      ctx.beginPath();
      ctx.ellipse(-70, yPos, 60, 24, 0.15, Math.PI * 0.8, Math.PI * 2.1);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(70, yPos, 60, 24, -0.15, -Math.PI * 0.1, Math.PI * 1.2);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.ellipse(28, 45, 68, 54, -0.35, 0, Math.PI * 2);
    ctx.fillStyle = isInverted ? '#cbd5e1' : '#1e293b';
    ctx.fill();
    ctx.strokeStyle = denseBoneColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(14, -40, 24, Math.PI * 1.1, Math.PI * 1.9);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = isInverted ? '#94a3b8' : '#111827';
    ctx.beginPath();
    ctx.arc(-70, 175, 75, Math.PI * 1.1, Math.PI * 1.9);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(70, 185, 75, Math.PI * 1.1, Math.PI * 1.9);
    ctx.fill();

    ctx.fillStyle = isInverted ? '#ffffff' : '#030712';
    ctx.fillRect(-6, -145, 12, 55);
  } else if (preset === 'brain_ct') {
    const sliceOffset = (sliceIdx - totalSlices / 2) * 5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 150, 170, 0, 0, Math.PI * 2);
    ctx.strokeStyle = denseBoneColor;
    ctx.lineWidth = 14;
    ctx.stroke();
    ctx.fillStyle = isInverted ? '#f8fafc' : '#0f172a';
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(0, 0, 140, 160, 0, 0, Math.PI * 2);
    ctx.fillStyle = isInverted ? '#e2e8f0' : '#1e293b';
    ctx.fill();

    ctx.strokeStyle = denseBoneColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -155);
    ctx.lineTo(0, 155);
    ctx.stroke();

    const ventScale = Math.max(0.4, 1.0 - Math.abs(sliceOffset) * 0.04);
    ctx.fillStyle = isInverted ? '#ffffff' : '#020617';
    ctx.beginPath();
    ctx.ellipse(18, -25 + sliceOffset, 12 * ventScale, 30 * ventScale, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-18, -25 + sliceOffset, 12 * ventScale, 30 * ventScale, -0.25, 0, Math.PI * 2);
    ctx.fill();

    if (Math.abs(sliceOffset) < 15) {
      ctx.fillRect(-3, -5, 6, 26);
    }

    ctx.strokeStyle = isInverted ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 8) {
      const x1 = Math.cos(angle) * 115;
      const y1 = Math.sin(angle) * 135;
      const x2 = Math.cos(angle) * 138;
      const y2 = Math.sin(angle) * 158;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  } else if (preset === 'spine_mri') {
    ctx.fillStyle = isInverted ? '#e2e8f0' : '#0f172a';
    ctx.fillRect(-130, -175, 260, 350);

    const lateralShift = (sliceIdx - totalSlices / 2) * 4;
    for (let i = 0; i < 6; i++) {
      const y = -135 + i * 50;
      const xShift = i === 5 ? 10 : Math.sin(i * 0.5) * 6;
      ctx.fillStyle = isInverted ? '#64748b' : '#94a3b8';
      ctx.fillRect(-48 + xShift + lateralShift * 0.3, y, 52, 34);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-48 + xShift + lateralShift * 0.3, y, 52, 34);

      if (i < 5) {
        ctx.fillStyle = i === 3 ? '#64748b' : '#cbd5e1';
        ctx.fillRect(-46 + xShift + lateralShift * 0.3, y + 36, 48, 11);
      }

      ctx.fillStyle = isInverted ? '#475569' : '#64748b';
      ctx.fillRect(36 + xShift, y + 6, 42, 16);
    }

    ctx.fillStyle = isInverted ? '#1e293b' : '#f1f5f9';
    ctx.fillRect(10, -155, 22, 310);
    ctx.strokeStyle = isInverted ? '#94a3b8' : '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(21, -155);
    ctx.lineTo(21, 145);
    ctx.stroke();
  } else if (preset === 'mammogram') {
    const isLeft = sliceIdx % 2 === 1;
    ctx.save();
    if (isLeft) ctx.scale(-1, 1);
    ctx.beginPath();
    ctx.moveTo(-160, -160);
    ctx.quadraticCurveTo(85, -135, 115, 0);
    ctx.quadraticCurveTo(85, 135, -160, 160);
    ctx.closePath();
    ctx.fillStyle = isInverted ? '#cbd5e1' : '#1e293b';
    ctx.fill();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.strokeStyle = fillColor;
    ctx.lineWidth = 3;
    for (let i = -4; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-150, i * 26);
      ctx.quadraticCurveTo(-20, i * 18, 80, i * 6);
      ctx.stroke();
    }
    ctx.restore();
  } else if (preset === 'fluoroscopy' || preset === 'dexa') {
    ctx.fillStyle = isInverted ? '#f1f5f9' : '#090d16';
    ctx.beginPath();
    ctx.arc(0, 0, 170, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 3;
    ctx.stroke();

    if (preset === 'dexa') {
      for (let i = -2; i <= 1; i++) {
        const y = i * 54;
        ctx.fillStyle = isInverted ? '#334155' : '#e2e8f0';
        ctx.fillRect(-40, y, 80, 42);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-48, y - 4, 96, 50);
      }
    } else {
      ctx.strokeStyle = denseBoneColor;
      ctx.lineWidth = 18;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-15, -150);
      ctx.bezierCurveTo(-10, -40, 20, 20, -20, 80);
      ctx.quadraticCurveTo(-60, 130, 35, 120);
      ctx.stroke();
    }
  } else {
    // Ultrasound Sector Probe Arc Simulation
    ctx.beginPath();
    ctx.moveTo(0, -140);
    ctx.arc(0, -140, 280, Math.PI * 0.35, Math.PI * 0.65);
    ctx.closePath();
    ctx.fillStyle = isInverted ? '#e2e8f0' : '#090d16';
    ctx.fill();

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1;
    for (let i = 0; i < 45; i++) {
      const angle = Math.PI * (0.38 + ((i + sliceIdx) % 20) * 0.012);
      const radius = 60 + ((i * 7 + sliceIdx * 11) % 190);
      const x = Math.cos(angle) * radius;
      const y = -140 + Math.sin(angle) * radius;
      ctx.strokeRect(x, y, 2, 2);
    }

    ctx.beginPath();
    ctx.ellipse(30, 20, 45, 25, 0.4, 0, Math.PI * 2);
    ctx.fillStyle = isInverted ? '#ffffff' : '#020617';
    ctx.fill();
    ctx.strokeStyle = denseBoneColor;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(-30, 40, 18, 0, Math.PI * 2);
    ctx.fillStyle = isInverted ? '#ffffff' : '#020617';
    ctx.fill();
    ctx.strokeStyle = denseBoneColor;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Projection Modifiers (MIP / MinIP / AIP)
  if (proj === 'mip') {
    // Maximum Intensity Projection: highlight vascular & high-density bone slabs
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, -100);
    ctx.lineTo(0, 60);
    ctx.moveTo(0, -30);
    ctx.quadraticCurveTo(-55, -10, -85, 35);
    ctx.moveTo(0, -30);
    ctx.quadraticCurveTo(55, -10, 85, 35);
    ctx.moveTo(-22, 10);
    ctx.quadraticCurveTo(-60, 45, -75, 95);
    ctx.moveTo(22, 10);
    ctx.quadraticCurveTo(60, 45, 75, 95);
    ctx.stroke();
    ctx.restore();
  } else if (proj === 'minip') {
    // Minimum Intensity Projection: emphasize low-density bronchial tree / airways
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -145);
    ctx.lineTo(0, -35);
    ctx.lineTo(-48, 25);
    ctx.moveTo(0, -35);
    ctx.lineTo(48, 25);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(56,189,248,0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  } else if (proj === 'aip') {
    // Average Intensity Projection: smooth thick-slab tissue overlay
    ctx.save();
    ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 148, 166, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // PET / Dual-Modality Image Fusion Overlay
  if (options?.fusion?.enabled) {
    ctx.save();
    const alpha = options.fusion.opacity;
    const hotspot1 = ctx.createRadialGradient(-28, -22, 4, -28, -22, 65);
    hotspot1.addColorStop(0, `rgba(253, 224, 71, ${alpha})`);
    hotspot1.addColorStop(0.45, `rgba(249, 115, 22, ${alpha * 0.78})`);
    hotspot1.addColorStop(0.8, `rgba(220, 38, 38, ${alpha * 0.35})`);
    hotspot1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hotspot1;
    ctx.beginPath();
    ctx.arc(-28, -22, 65, 0, Math.PI * 2);
    ctx.fill();

    const hotspot2 = ctx.createRadialGradient(34, 30, 4, 34, 30, 50);
    hotspot2.addColorStop(0, `rgba(250, 204, 21, ${alpha * 0.85})`);
    hotspot2.addColorStop(0.55, `rgba(234, 88, 12, ${alpha * 0.5})`);
    hotspot2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hotspot2;
    ctx.beginPath();
    ctx.arc(34, 30, 50, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Colour & Spectral Doppler Ultrasound Overlay
  if (options?.doppler?.colorDoppler && preset === 'abdomen_us') {
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-65, -20, 130, 85);

    const flowGrad = ctx.createLinearGradient(-45, 0, 45, 45);
    flowGrad.addColorStop(0, 'rgba(239, 68, 68, 0.75)');
    flowGrad.addColorStop(0.48, 'rgba(234, 179, 8, 0.55)');
    flowGrad.addColorStop(0.52, 'rgba(59, 130, 246, 0.75)');
    flowGrad.addColorStop(1, 'rgba(37, 99, 235, 0.55)');
    ctx.fillStyle = flowGrad;
    ctx.beginPath();
    ctx.ellipse(25, 20, 36, 16, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Segmented Anatomical Structures Overlay
  if (options?.segmentations) {
    options.segmentations
      .filter((s) => s.visible)
      .forEach((seg) => {
        ctx.save();
        ctx.strokeStyle = seg.color;
        ctx.lineWidth = 2.2;
        ctx.fillStyle = `${seg.color}33`;
        ctx.beginPath();
        ctx.ellipse(seg.x, seg.y, seg.rx, seg.ry, 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = seg.color;
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${seg.name} (${seg.volumeCm3.toFixed(1)} cm³)`, seg.x, seg.y - seg.ry - 6);
        ctx.restore();
      });
  }

  ctx.globalAlpha = 1;
}

export function sampleCanvasRoiStats(
  canvas: HTMLCanvasElement,
  pts: Array<{ x: number; y: number }>,
  zoom: number,
  pan: { x: number; y: number },
  tool: 'ellipse_roi' | 'rectangle_roi' | 'freehand_roi' | 'circumference' | 'area' | 'volume',
  modality: string,
  rotationDeg = 0,
  flipH = false,
  flipV = false
): RoiPixelStats {
  const ctx = canvas.getContext('2d');
  const rad = (rotationDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  // Convert local centered coords back to canvas pixel bounding box with full transform
  const screenPts = pts.map((p) => {
    const fx = p.x * (flipH ? -1 : 1) * zoom;
    const fy = p.y * (flipV ? -1 : 1) * zoom;
    const rx = fx * cosA - fy * sinA;
    const ry = fx * sinA + fy * cosA;
    return {
      sx: Math.round(canvas.width / 2 + pan.x + rx),
      sy: Math.round(canvas.height / 2 + pan.y + ry)
    };
  });

  const xs = screenPts.map((p) => p.sx);
  const ys = screenPts.map((p) => p.sy);
  const minX = Math.max(0, Math.min(canvas.width - 2, Math.min(...xs)));
  const maxX = Math.min(canvas.width - 1, Math.max(minX + 1, Math.max(...xs)));
  const minY = Math.max(0, Math.min(canvas.height - 2, Math.min(...ys)));
  const maxY = Math.min(canvas.height - 1, Math.max(minY + 1, Math.max(...ys)));
  const bw = Math.max(2, maxX - minX);
  const bh = Math.max(2, maxY - minY);

  // Calibrated pixel spacing 0.42 mm/pixel in patient image coordinate space -> 0.042 cm/pixel
  const pxToCm = 0.042;
  const localXs = pts.map((p) => p.x);
  const localYs = pts.map((p) => p.y);
  const cmW = Math.max(0.08, (Math.max(...localXs) - Math.min(...localXs)) * pxToCm);
  const cmH = Math.max(0.08, (Math.max(...localYs) - Math.min(...localYs)) * pxToCm);

  let areaCm2 = cmW * cmH;
  let circumferenceCm = 2 * (cmW + cmH);
  if (tool === 'ellipse_roi' || tool === 'circumference' || tool === 'volume') {
    const a = cmW / 2;
    const b = cmH / 2;
    areaCm2 = Math.PI * a * b;
    circumferenceCm = Math.PI * (3 * (a + b) - Math.sqrt(Math.max(0, (3 * a + b) * (a + 3 * b))));
  } else if (tool === 'freehand_roi' && pts.length >= 3) {
    let polyArea = 0;
    let perim = 0;
    for (let i = 0; i < pts.length; i++) {
      const p1 = pts[i];
      const p2 = pts[(i + 1) % pts.length];
      polyArea += p1.x * p2.y - p2.x * p1.y;
      perim += Math.hypot(p2.x - p1.x, p2.y - p1.y);
    }
    areaCm2 = Math.max(0.02, Math.abs(polyArea / 2) * pxToCm * pxToCm);
    circumferenceCm = Math.max(0.2, perim * pxToCm);
  }

  // Ellipsoid geometric volume approximation V = (pi/6) * L * W * D
  const avgDiam = Math.sqrt(Math.max(0.01, areaCm2 * 4) / Math.PI);
  const volumeCm3 = (Math.PI / 6) * cmW * cmH * avgDiam;

  const huValues: number[] = [];
  if (ctx && bw > 0 && bh > 0 && minX + 1 < canvas.width && minY + 1 < canvas.height) {
    try {
      const sampleW = Math.max(1, Math.min(bw, canvas.width - minX, 200));
      const sampleH = Math.max(1, Math.min(bh, canvas.height - minY, 200));
      const imgData = ctx.getImageData(minX, minY, sampleW, sampleH).data;
      for (let i = 0; i < imgData.length; i += 16) {
        const lum = (imgData[i] + imgData[i + 1] + imgData[i + 2]) / 3; // 0..255
        const hu = modality === 'CT' ? Math.round((lum / 255) * 2000 - 1000) : Math.round(lum * 4);
        huValues.push(hu);
      }
    } catch {
      // ignore security errors if any
    }
  }

  if (huValues.length === 0) huValues.push(35, 42, 38, 45);
  const mean = huValues.reduce((s, v) => s + v, 0) / huValues.length;
  const minHu = Math.min(...huValues);
  const maxHu = Math.max(...huValues);
  const variance = huValues.reduce((s, v) => s + (v - mean) ** 2, 0) / huValues.length;
  const sdHu = Math.sqrt(variance);

  return {
    areaCm2: Number(areaCm2.toFixed(2)),
    circumferenceCm: Number(circumferenceCm.toFixed(2)),
    volumeCm3: Number(volumeCm3.toFixed(2)),
    meanHu: Number(mean.toFixed(1)),
    minHu,
    maxHu,
    sdHu: Number(sdHu.toFixed(1))
  };
}

export function calculateObstetricMetrics(params: {
  bpdMm: number;
  hcMm: number;
  acMm: number;
  flMm: number;
  crlMm?: number;
}) {
  const bpdCm = params.bpdMm / 10;
  const hcCm = params.hcMm / 10;
  const acCm = params.acMm / 10;
  const flCm = params.flMm / 10;

  // Hadlock 4-parameter EFW (grams): log10(EFW) = 1.3596 + 0.0064*HC + 0.0424*AC + 0.174*FL + 0.00061*BPD*AC - 0.00386*AC*FL
  const log10Efw =
    1.3596 +
    0.0064 * hcCm +
    0.0424 * acCm +
    0.174 * flCm +
    0.00061 * bpdCm * acCm -
    0.00386 * acCm * flCm;
  const efwGrams = Math.round(Math.pow(10, log10Efw));

  // Gestational Age (weeks) via composite biometric formula
  const gaWeeks =
    params.crlMm && params.crlMm > 5 && params.crlMm < 85
      ? Number((8.052 * Math.sqrt(params.crlMm * 1.037) + 23.73) / 7)
      : Number((9.54 + 1.482 * bpdCm + 0.1676 * bpdCm * bpdCm + flCm * 1.2) / 2 + 6.5);

  const clampedGa = Math.max(6, Math.min(42, Number(gaWeeks.toFixed(1))));
  const remainingDays = Math.round((40 - clampedGa) * 7);
  const eddDate = new Date(Date.now() + remainingDays * 86400000).toISOString().split('T')[0];

  return {
    efwGrams: Math.max(80, efwGrams),
    gaWeeks: clampedGa,
    eddDate
  };
}
