(function () {
    // Elements
    const video = document.getElementById('video');
    const canvas = document.getElementById('view');
    const ctx = canvas.getContext('2d', { alpha: false });
    const startBtn = document.getElementById('startBtn');
    const stopBtn = document.getElementById('stopBtn');
    const clearBtn = document.getElementById('clearBtn');
    const togglePaintBtn = document.getElementById('togglePaintBtn');
    const toggleOverlayBtn = document.getElementById('toggleOverlayBtn');
    const camStatus = document.getElementById('camStatus');
    const pinchStatus = document.getElementById('pinchStatus');
    const info = document.getElementById('info');
    const hint = document.getElementById('hint');

    // State
    let stream = null;
    let running = false;
    let showPaint = true;
    let showOverlay = true;

    // persistent drawing paths (handedness keyed)
    const paths = { Left: [], Right: [] };
    // pinch state per hand
    const handState = {
      Left: { pinching: false, lastMid: null },
      Right: { pinching: false, lastMid: null }
    };

    const connections = [
      [0,1],[1,2],[2,3],[3,4],    // thumb
      [0,5],[5,6],[6,7],[7,8],    // index
      [5,9],[9,10],[10,11],[11,12], // middle
      [9,13],[13,14],[14,15],[15,16], // ring
      [13,17],[17,18],[18,19],[19,20], // pinky
      [0,17] // palm base
    ];

    // Colors for fingers (approx)
    const fingerColors = {
      thumb: 'rgba(255,160,120,0.95)',
      index: 'rgba(120,200,255,0.95)',
      middle: 'rgba(180,120,255,0.95)',
      ring: 'rgba(120,255,180,0.95)',
      pinky: 'rgba(255,140,200,0.95)',
      palm: 'rgba(255,255,255,0.85)'
    };

    // --- MediaPipe Hands ---
    const hands = new Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
    });

    hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.6
    });

    hands.onResults(onResults);

    // Resize canvas function
    function resize() {
      const DPR = window.devicePixelRatio || 1;
      canvas.width = Math.floor(window.innerWidth * DPR);
      canvas.height = Math.floor(window.innerHeight * DPR);
      canvas.style.width = window.innerWidth + 'px';
      canvas.style.height = window.innerHeight + 'px';
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0); // scale drawing for DPR
    }
    window.addEventListener('resize', resize);
    resize();

    // Camera control
    startBtn.addEventListener('click', startCamera);
    stopBtn.addEventListener('click', stopCamera);
    clearBtn.addEventListener('click', () => { paths.Left = []; paths.Right = []; });
    togglePaintBtn.addEventListener('click', () => {
      showPaint = !showPaint;
      //togglePaintBtn.textContent = `Paint: ${showPaint ? 'ON' : 'OFF'}`;
    });
    toggleOverlayBtn.addEventListener('click', () => {
      showOverlay = !showOverlay;
      //toggleOverlayBtn.textContent = `Overlay: ${showOverlay ? 'ON' : 'OFF'}`;
    });

    async function startCamera() {
      startBtn.disabled = true;
      camStatus.textContent = 'Camera: requesting permission...';
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            facingMode: 'user'
          },
          audio: false
        });
        video.srcObject = stream;
        await video.play();
        running = true;
        stopBtn.disabled = false;
        camStatus.textContent = 'Camera: running';
        // start processing loop
        requestAnimationFrame(processFrame);
      } catch (err) {
        console.error('getUserMedia error', err);
        startBtn.disabled = false;
        stopBtn.disabled = true;
        running = false;
        camStatus.textContent = err.name === 'NotAllowedError' ? 'Permission denied' : 'Camera error';
        hint.textContent = err.message || err.name;
      }
    }

    function stopCamera() {
      running = false;
      startBtn.disabled = false;
      stopBtn.disabled = true;
      if (stream) {
        stream.getTracks().forEach(t => t.stop());
        stream = null;
      }
      camStatus.textContent = 'Camera: stopped';
      // clear current overlays but keep drawing (paths) unless user clears
      ctx.clearRect(0,0,canvas.width,canvas.height);
    }

    // Main frame loop: draw video to canvas, then send to MediaPipe for detection
    async function processFrame() {
      if (!running) return;
      // draw mirrored video to canvas
      const w = canvas.width / (window.devicePixelRatio || 1);
      const h = canvas.height / (window.devicePixelRatio || 1);
      // clear
      ctx.clearRect(0,0, w, h);
      // mirror horizontally: translate + scale
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      try {
        ctx.drawImage(video, 0, 0, w, h);
      } catch (err) {
        // sometimes drawImage fails if no frames yet
      }
      ctx.restore();

      // send current video element to MediaPipe
      try {
        await hands.send({ image: video });
      } catch (err) {
        // ignore transient errors
        // console.warn('hands.send error', err);
      }

      requestAnimationFrame(processFrame);
    }

    // Convert a normalized landmark to canvas px, accounting for mirrored drawing
    function landmarkToPx(lm, canvasW, canvasH) {
      // MediaPipe coordinates are relative to the image (0..1). We mirrored the drawn video,
      // so invert X here to align overlays with mirrored image.
      return {
        x: (1 - lm.x) * canvasW,
        y: lm.y * canvasH
      };
    }

function onResults(results) {
  const w = canvas.width / (window.devicePixelRatio || 1);
  const h = canvas.height / (window.devicePixelRatio || 1);

  // We'll redraw overlays on top of the video we already painted in processFrame,
  // so draw landmarks / skeleton / paths now.

  // First draw persistent paths (paint)
  if (showPaint) {
  if (!state.pinching) {
    // Always start a new path on pinch begin
    if (!paths[side]) paths[side] = [];
    paths[side].push([]);
  }
  // Always add the point to the current (last) path
  paths[side][paths[side].length - 1].push({ x: midX, y: midY, time: Date.now() });
}

  // If there are landmarks, draw overlays (skeletons, points, pinch lines)
  const multi = results.multiHandLandmarks || [];
  const handedness = results.multiHandedness || [];

  // Compute dynamic threshold (pixels)
  const baseThreshold = Math.min(w, h) * 0.045; // ~4.5% of min dim
  const thresholdPx = Math.max(24, Math.min(140, baseThreshold));
  info.textContent = `Threshold: ${Math.round(thresholdPx)} px`;

  // reset pinch status text
  let statusLines = [];

  for (let i = 0; i < multi.length; i++) {
    const lmList = multi[i];
    const handLabel = (handedness[i] && handedness[i].label) ? handedness[i].label : ('H' + i);
    const pts = lmList.map(lm => landmarkToPx(lm, w, h));

    if (showOverlay) {
      // skeleton
      ctx.lineWidth = Math.max(1, Math.min(3, (w+h)/1000));
      for (const pair of connections) {
        const a = pts[pair[0]];
        const b = pts[pair[1]];
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      // fingertips and labels
      drawLandmark(pts[4], fingerColors.thumb, 8); // thumb tip
      drawLandmark(pts[8], fingerColors.index, 8); // index tip
      drawLandmark(pts[0], fingerColors.palm, 6); // wrist
      // draw all landmarks small
      for (let k=0;k<pts.length;k++){
        drawLandmark(pts[k], 'rgba(255,255,255,0.08)', 3);
      }

      // label hand near wrist
      const wrist = pts[0];
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(wrist.x - 44, wrist.y - 30, 88, 20);
      ctx.fillStyle = '#fff';
      ctx.font = '12px Inter, sans-serif';
      ctx.fillText(handLabel, wrist.x - 28, wrist.y - 16);
    }

    // Evaluate pinch: distance between thumb tip (4) and index tip (8)
    const t = pts[4];
    const idx = pts[8];
    const dx = t.x - idx.x;
    const dy = t.y - idx.y;
    const distPx = Math.hypot(dx, dy);

    const side = handLabel === 'Left' || handLabel === 'Right' ? handLabel : (i===0 ? 'Right' : 'Left');
    const state = handState[side] || (handState[side] = { pinching:false, lastMid:null });

    if (distPx < thresholdPx) {
      // pinching
      // draw connecting line with glow
      ctx.lineWidth = Math.max(3, (w+h)/600);
      ctx.strokeStyle = 'rgba(126,252,111,0.98)';
      ctx.beginPath();
      ctx.moveTo(t.x, t.y);
      ctx.lineTo(idx.x, idx.y);
      ctx.stroke();

      // glow
      ctx.lineWidth = Math.max(14, (w+h)/200);
      ctx.strokeStyle = 'rgba(126,252,111,0.12)';
      ctx.beginPath();
      ctx.moveTo(t.x, t.y);
      ctx.lineTo(idx.x, idx.y);
      ctx.stroke();

      // compute midpoint (where paint will go)
      const midX = (t.x + idx.x) / 2;
      const midY = (t.y + idx.y) / 2;

      // paint persistent trail if enabled
      if (showPaint) {
        // if previously pinching, push continuous points, otherwise start new
        if (!state.pinching) {
  // Start a new path but don't connect to old point
  if (!paths[side]) paths[side] = [];
  paths[side].push([]);
} 

// Always add the current point to the active path
paths[side][paths[side].length - 1].push({ x: midX, y: midY, time: Date.now() });

      }

      // update state
      state.pinching = true;
      state.lastMid = { x: midX, y: midY };

      statusLines.push(`${side}: PINCH (${Math.round(distPx)}px)`);

      // small marker at midpoint
      ctx.beginPath();
      ctx.fillStyle = 'rgba(126,252,111,0.95)';
      ctx.arc(midX, midY, Math.max(6, (w+h)/500), 0, Math.PI*2);
      ctx.fill();

    } else {
      // not pinching
      if (state.pinching) {
        // pinch ended — leave path as-is
        state.pinching = false;
        state.lastMid = null;
      }
      statusLines.push(`${side}: open (${Math.round(distPx)}px)`);
    }

    // show numeric distance near index
    if (showOverlay) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(idx.x + 8, idx.y - 18, 72, 20);
      ctx.fillStyle = '#fff';
      ctx.font = '12px Inter, sans-serif';
      ctx.fillText(`${Math.round(distPx)}px`, idx.x + 12, idx.y - 5);
    }
  } // end for each hand

  // draw paths again on top so they're visible
  if (showPaint) {
    drawPath(paths.Left, 'rgba(126,252,111,0.95)', 6);
    drawPath(paths.Right, 'rgba(120,200,255,0.95)', 6);
  }

  // update UI status text
  pinchStatus.textContent = statusLines.join('  |  ') || 'Pinch: —';
}

    // helper to draw small filled circle
    function drawLandmark(p, color, r) {
      ctx.beginPath();
      ctx.fillStyle = color;
      ctx.arc(p.x, p.y, r, 0, Math.PI*2);
      ctx.fill();
    }


    // helper to render a path array
    function drawPath(pathArray, strokeStyle, lineWidth) {
        if (!pathArray || pathArray.length === 0) return;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.lineWidth = lineWidth;
            ctx.strokeStyle = strokeStyle;
        for (const path of pathArray) {
        if (path.length < 2) continue;
            ctx.beginPath();
            ctx.moveTo(path[0].x, path[0].y);
        for (let i = 1; i < path.length; i++) {
            const p = path[i];
            ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
  }
}

    // Optional: keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.key === 'c') { paths.Left = []; paths.Right = []; }
      if (e.key === 'p') { showPaint = !showPaint; togglePaintBtn.textContent = `Paint: ${showPaint ? 'ON':'OFF'}`; }
      if (e.key === 'o') { showOverlay = !showOverlay; toggleOverlayBtn.textContent = `Overlay: ${showOverlay ? 'ON':'OFF'}`; }
    });

    // Expose stop camera on unload
    window.addEventListener('pagehide', stopCamera);
    window.addEventListener('beforeunload', stopCamera);

  })();