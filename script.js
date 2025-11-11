// ESP32 Configuration
const ESP32_IP = '192.168.213.123'; // เปลี่ยนเป็น IP ของ ESP32 ของคุณ
const ESP32_PORT = 80;
const API_BASE = `http://${ESP32_IP}:${ESP32_PORT}`;

// State Management
let currentAngle = 90;
let currentSpeed = 50;
let selectedMode = null;
let modeSettings = {
    1: { forwardDuration: 3, backwardDuration: 3, sets: 1 },
    2: { sets: 1 },
    3: { sets: 1 },
    4: { sets: 1 }
};

let isRunning = false;
let stopRequested = false;
let executionTimeout = null;

// DOM Elements
const angleSlider = document.getElementById('angle-slider');
const speedSlider = document.getElementById('speed-slider');
const angleValue = document.getElementById('angle-value');
const speedValue = document.getElementById('speed-value');
const applyBtn = document.getElementById('apply-btn');
const modeSelectBtn = document.getElementById('mode-select-btn');
const modeInfo = document.getElementById('mode-info');
const startBtn = document.getElementById('start-btn');
const popupOverlay = document.getElementById('popup-overlay');
const settingsPopupOverlay = document.getElementById('settings-popup-overlay');
const closePopup = document.getElementById('close-popup');
const closeSettingsPopup = document.getElementById('close-settings-popup');
const modeCards = document.querySelectorAll('.mode-card');
const saveSettingsBtn = document.getElementById('save-settings-btn');
const forwardDurationInput = document.getElementById('forward-duration');
const backwardDurationInput = document.getElementById('backward-duration');
const setsCountInput = document.getElementById('sets-count');
const settingsModeNumber = document.getElementById('settings-mode-number');
const stopBtn = document.getElementById('stop-btn');
const cameraControlBtn = document.getElementById('camera-control-btn');
const cameraPopupOverlay = document.getElementById('camera-popup-overlay');
const closeCameraPopup = document.getElementById('close-camera-popup');
const toggleCameraBtn = document.getElementById('toggle-camera-btn');
const cameraContainer = document.getElementById('camera-container');
const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const statusText = document.getElementById('status-text');
const countdownDisplay = document.getElementById('countdown-display');
const fingerCountDisplay = document.getElementById('finger-count-display');
const countdownDurationInput = document.getElementById('countdown-duration');

// Camera and Hand Tracking State
let cameraActive = false;
let handDetector = null;
let currentFingerCount = 0;
let detectedFingerCount = 0;
let countdownTime = 3;
let countdownActive = false;
let countdownInterval = null;
let fingerDetectionStartTime = null;
let isDetectingFingers = false;
let fingerCountHistory = [];
const HISTORY_SIZE = 5; // Smoothing: use average of last 5 detections
let animationFrameId = null;

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    initializeEventListeners();
    updateStartButton();
});

function initializeEventListeners() {
    // Slider events
    angleSlider.addEventListener('input', (e) => {
        currentAngle = parseInt(e.target.value);
        angleValue.textContent = `${currentAngle}°`;
    });

    speedSlider.addEventListener('input', (e) => {
        currentSpeed = parseInt(e.target.value);
        speedValue.textContent = `${currentSpeed}%`;
    });

    // Apply button
    applyBtn.addEventListener('click', applyServoSettings);

    // Mode selection
    modeSelectBtn.addEventListener('click', () => {
        showPopup(popupOverlay);
    });

    // Close popups
    closePopup.addEventListener('click', () => {
        hidePopup(popupOverlay);
    });

    closeSettingsPopup.addEventListener('click', () => {
        hidePopup(settingsPopupOverlay);
    });

    // Close popup when clicking outside
    popupOverlay.addEventListener('click', (e) => {
        if (e.target === popupOverlay) {
            hidePopup(popupOverlay);
        }
    });

    settingsPopupOverlay.addEventListener('click', (e) => {
        if (e.target === settingsPopupOverlay) {
            hidePopup(settingsPopupOverlay);
        }
    });

    // Mode card selection
    modeCards.forEach(card => {
        card.addEventListener('click', () => {
            const mode = parseInt(card.dataset.mode);
            selectMode(mode);
            hidePopup(popupOverlay);
            
            // Show settings popup for mode 1
            if (mode === 1) {
                showModeSettings(mode);
            }
        });
    });

    // Save settings
    saveSettingsBtn.addEventListener('click', saveModeSettings);

    // Start button
    startBtn.addEventListener('click', startMode);

    // Stop button
    stopBtn.addEventListener('click', stopMode);

    // Camera control
    cameraControlBtn.addEventListener('click', () => {
        showPopup(cameraPopupOverlay);
    });

    closeCameraPopup.addEventListener('click', () => {
        if (cameraActive) {
            stopCamera();
        }
        hidePopup(cameraPopupOverlay);
    });

    cameraPopupOverlay.addEventListener('click', (e) => {
        if (e.target === cameraPopupOverlay) {
            if (cameraActive) {
                stopCamera();
            }
            hidePopup(cameraPopupOverlay);
        }
    });

    toggleCameraBtn.addEventListener('click', toggleCamera);

    // Initialize MediaPipe Hands after a short delay to ensure scripts are loaded
    setTimeout(() => {
        initializeHandTracking();
    }, 500);
}

function applyServoSettings() {
    // Send command to ESP32 to set servo angle and speed for all 4 wheels
    const command = {
        action: 'set_servo',
        angle: currentAngle,
        speed: currentSpeed,
        wheels: [1, 2, 3, 4] // ทั้ง 4 ล้อ
    };

    sendCommandToESP32(command);
    
    // Visual feedback
    applyBtn.classList.add('loading');
    setTimeout(() => {
        applyBtn.classList.remove('loading');
        showNotification('✅ ตั้งค่า Servo สำเร็จ!', 'success');
    }, 500);
}

function selectMode(mode) {
    selectedMode = mode;
    
    // Update UI
    modeCards.forEach(card => {
        card.classList.remove('selected');
        if (parseInt(card.dataset.mode) === mode) {
            card.classList.add('selected');
        }
    });

    // Update mode info
    const modeNames = {
        1: 'โหมด 1: วิ่งไปด้านหน้า → ถอยหลัง',
        2: 'โหมด 2',
        3: 'โหมด 3',
        4: 'โหมด 4'
    };
    
    let infoHTML = `<p><strong>โหมดที่เลือก:</strong> ${modeNames[mode]}</p>`;
    
    if (mode === 1 && modeSettings[1].forwardDuration) {
        infoHTML += `<p>ไปด้านหน้า: ${modeSettings[1].forwardDuration} วินาที | ถอยหลัง: ${modeSettings[1].backwardDuration} วินาที</p>`;
        infoHTML += `<p>จำนวนเซ็ท: ${modeSettings[1].sets || 1} รอบ</p>`;
    } else if (modeSettings[mode] && modeSettings[mode].sets) {
        infoHTML += `<p>จำนวนเซ็ท: ${modeSettings[mode].sets} รอบ</p>`;
        infoHTML += '<p>กรุณาตั้งค่าโหมดก่อนเริ่ม</p>';
    } else {
        infoHTML += '<p>กรุณาตั้งค่าโหมดก่อนเริ่ม</p>';
    }
    
    modeInfo.innerHTML = infoHTML;

    updateStartButton();
}

function showModeSettings(mode) {
    settingsModeNumber.textContent = mode;
    
    // Show/hide mode 1 specific settings
    const mode1Settings = document.getElementById('mode1-settings');
    if (mode === 1) {
        mode1Settings.style.display = 'flex';
        mode1Settings.style.flexDirection = 'column';
        mode1Settings.style.gap = '20px';
    } else {
        mode1Settings.style.display = 'none';
    }
    
    // Load existing settings
    if (modeSettings[mode]) {
        if (modeSettings[mode].forwardDuration) {
            forwardDurationInput.value = modeSettings[mode].forwardDuration;
        }
        if (modeSettings[mode].backwardDuration) {
            backwardDurationInput.value = modeSettings[mode].backwardDuration;
        }
        if (modeSettings[mode].sets) {
            setsCountInput.value = modeSettings[mode].sets;
        } else {
            setsCountInput.value = 1;
        }
    } else {
        setsCountInput.value = 1;
    }
    
    showPopup(settingsPopupOverlay);
}

function saveModeSettings() {
    const mode = selectedMode;
    
    if (mode === 1) {
        modeSettings[1] = {
            forwardDuration: parseInt(forwardDurationInput.value),
            backwardDuration: parseInt(backwardDurationInput.value),
            sets: parseInt(setsCountInput.value) || 1
        };
    } else {
        // สำหรับโหมดอื่นๆ
        if (!modeSettings[mode]) {
            modeSettings[mode] = {};
        }
        modeSettings[mode].sets = parseInt(setsCountInput.value) || 1;
    }
    
    hidePopup(settingsPopupOverlay);
    selectMode(mode); // Refresh mode info
    
    showNotification('💾 บันทึกการตั้งค่าเรียบร้อย!', 'success');
}

function startMode() {
    if (!selectedMode) {
        showNotification('⚠️ กรุณาเลือกโหมดก่อน', 'warning');
        return;
    }

    if (selectedMode === 1 && (!modeSettings[1].forwardDuration || !modeSettings[1].backwardDuration)) {
        showNotification('⚠️ กรุณาตั้งค่าโหมดก่อนเริ่ม', 'warning');
        return;
    }

    if (isRunning) {
        showNotification('⚠️ ระบบกำลังทำงานอยู่', 'warning');
        return;
    }

    // Reset stop flag
    stopRequested = false;
    isRunning = true;

    // Update UI
    startBtn.disabled = true;
    startBtn.innerHTML = '<span class="icon">⏳</span> กำลังทำงาน...';
    stopBtn.disabled = false;

    // Send only mode value to ESP32
    sendModeToESP32(selectedMode);
    
    // Calculate total duration for mode 1 (including sets)
    let totalDuration = 0;
    if (selectedMode === 1) {
        const sets = modeSettings[1].sets || 1;
        const oneSetDuration = (modeSettings[1].forwardDuration + modeSettings[1].backwardDuration + 0.5) * 1000; // +0.5 for delay between sets
        totalDuration = oneSetDuration * sets;
    } else {
        totalDuration = 10000; // Default for other modes
    }

    // Re-enable button after execution
    executionTimeout = setTimeout(() => {
        if (!stopRequested) {
            resetButtons();
            showNotification('✅ ทำงานเสร็จสิ้น!', 'success');
        }
    }, totalDuration);
}

function stopMode() {
    if (!isRunning) {
        return;
    }

    stopRequested = true;
    isRunning = false;

    // Send stop command to ESP32
    const command = {
        action: 'stop_mode'
    };

    sendCommandToESP32(command);

    // Clear timeout
    if (executionTimeout) {
        clearTimeout(executionTimeout);
        executionTimeout = null;
    }

    resetButtons();
    showNotification('⏹️ หยุดทำงานแล้ว', 'info');
}

function resetButtons() {
    isRunning = false;
    startBtn.disabled = false;
    startBtn.innerHTML = '<span class="icon">🚀</span> เริ่มทำงาน';
    stopBtn.disabled = true;
    updateStartButton();
}

function updateStartButton() {
    if (isRunning) {
        startBtn.disabled = true;
        stopBtn.disabled = false;
        return;
    }

    if (selectedMode) {
        if (selectedMode === 1) {
            startBtn.disabled = !(modeSettings[1].forwardDuration && modeSettings[1].backwardDuration && modeSettings[1].sets);
        } else {
            // สำหรับโหมดอื่นๆ ต้องมีจำนวนเซ็ท
            startBtn.disabled = !(modeSettings[selectedMode] && modeSettings[selectedMode].sets);
        }
        stopBtn.disabled = true;
    } else {
        startBtn.disabled = true;
        stopBtn.disabled = true;
    }
}

function showPopup(popup) {
    popup.classList.add('active');
    document.body.style.overflow = 'hidden';
}

function hidePopup(popup) {
    popup.classList.remove('active');
    document.body.style.overflow = 'auto';
}

function sendModeToESP32(mode) {
    // Send only mode value (1-4) to ESP32
    fetch(`${API_BASE}/mode`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ mode: mode })
    })
    .then(response => response.json())
    .then(data => {
        console.log('ESP32 Response:', data);
    })
    .catch(error => {
        console.error('Error sending mode:', error);
        showNotification('❌ ไม่สามารถเชื่อมต่อ ESP32 ได้', 'error');
    });
}

function sendCommandToESP32(command) {
    // Send HTTP POST request to ESP32
    fetch(`${API_BASE}/control`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(command)
    })
    .then(response => response.json())
    .then(data => {
        console.log('ESP32 Response:', data);
    })
    .catch(error => {
        console.error('Error sending command:', error);
        showNotification('❌ ไม่สามารถเชื่อมต่อ ESP32 ได้', 'error');
    });
}

function showNotification(message, type = 'info') {
    // Create notification element
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.textContent = message;
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: ${type === 'success' ? '#4CAF50' : type === 'error' ? '#f44336' : type === 'warning' ? '#ff9800' : '#2196F3'};
        color: white;
        padding: 15px 25px;
        border-radius: 15px;
        box-shadow: 0 4px 20px rgba(0,0,0,0.3);
        z-index: 2000;
        animation: slideInRight 0.3s ease;
        font-weight: 600;
    `;

    document.body.appendChild(notification);

    // Remove after 3 seconds
    setTimeout(() => {
        notification.style.animation = 'slideOutRight 0.3s ease';
        setTimeout(() => {
            document.body.removeChild(notification);
        }, 300);
    }, 3000);
}

// Hand Tracking Functions
let initAttempts = 0;
const MAX_INIT_ATTEMPTS = 20;

function initializeHandTracking() {
    initAttempts++;
    
    // Wait for MediaPipe to load - ตรวจสอบหลายแบบ
    const HandsAvailable = typeof Hands !== 'undefined' || 
                           typeof window.Hands !== 'undefined' ||
                           (window.self && window.self.Hands);
    
    if (!HandsAvailable) {
        if (initAttempts < MAX_INIT_ATTEMPTS) {
            console.log(`Waiting for MediaPipe to load... (attempt ${initAttempts})`);
            setTimeout(initializeHandTracking, 500);
        } else {
            console.error('MediaPipe failed to load after multiple attempts');
            if (statusText) {
                statusText.textContent = '❌ ไม่สามารถโหลด MediaPipe ได้ - กรุณารีเฟรชหน้าเว็บ';
            }
            // Try one more time with different CDN
            loadMediaPipeFromUnpkg();
        }
        return;
    }

    console.log('Initializing MediaPipe Hands...');
    try {
        // ใช้ Hands จาก global scope
        const HandsClass = typeof Hands !== 'undefined' ? Hands : 
                          typeof window.Hands !== 'undefined' ? window.Hands :
                          window.self.Hands;
        
        handDetector = new HandsClass({
            locateFile: (file) => {
                // ใช้หลาย CDN เป็น fallback
                return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
            }
        });

        handDetector.setOptions({
            maxNumHands: 1,
            modelComplexity: 1,
            minDetectionConfidence: 0.5,
            minTrackingConfidence: 0.5
        });

        handDetector.onResults(onHandResults);
        console.log('✅ MediaPipe Hands initialized successfully');
        
        // Update status if camera is active
        if (cameraActive && statusText) {
            statusText.textContent = 'พร้อมตรวจจับนิ้ว';
        }
        
        // Reset attempts counter
        initAttempts = 0;
    } catch (error) {
        console.error('Error initializing MediaPipe Hands:', error);
        if (initAttempts < MAX_INIT_ATTEMPTS) {
            setTimeout(initializeHandTracking, 500);
        } else {
            loadMediaPipeFromUnpkg();
        }
    }
}

function loadMediaPipeFromUnpkg() {
    // Fallback: load MediaPipe from unpkg
    if (document.getElementById('mediapipe-hands-unpkg')) return;
    
    console.log('Trying to load MediaPipe from unpkg...');
    const script = document.createElement('script');
    script.id = 'mediapipe-hands-unpkg';
    script.src = 'https://unpkg.com/@mediapipe/hands@0.4.1675469404/hands.js';
    script.onload = () => {
        console.log('MediaPipe loaded from unpkg');
        initAttempts = 0; // Reset counter
        setTimeout(initializeHandTracking, 500);
    };
    script.onerror = () => {
        console.error('Failed to load MediaPipe from unpkg');
        if (statusText) {
            statusText.textContent = '❌ ไม่สามารถโหลด MediaPipe ได้ - กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต';
        }
    };
    document.head.appendChild(script);
}

function onHandResults(results) {
    if (!cameraActive || !ctx || !canvas) return;
    
    try {
        ctx.save();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        // Draw video frame
        if (results.image) {
            ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height);
        }

        if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
            const landmarks = results.multiHandLandmarks[0];
            
            // Draw hand landmarks
            landmarks.forEach((landmark, index) => {
                const x = landmark.x * canvas.width;
                const y = landmark.y * canvas.height;
                ctx.fillStyle = '#FF0000';
                ctx.beginPath();
                ctx.arc(x, y, 3, 0, 2 * Math.PI);
                ctx.fill();
            });

            // Count fingers with smoothing
            const rawFingerCount = countFingersFromLandmarks(landmarks);
            
            // Debug log
            if (rawFingerCount > 0) {
                console.log('Detected fingers:', rawFingerCount);
            }
            
            // Add to history for smoothing
            fingerCountHistory.push(rawFingerCount);
            if (fingerCountHistory.length > HISTORY_SIZE) {
                fingerCountHistory.shift();
            }
            
            // Get smoothed finger count (most common in recent history)
            const smoothedCount = getSmoothedFingerCount();
            currentFingerCount = smoothedCount;
            
            if (fingerCountDisplay) {
                fingerCountDisplay.textContent = `${smoothedCount} นิ้ว`;
            }

            // Handle finger detection for mode activation
            if (smoothedCount > 0 && smoothedCount <= 5) {
                handleFingerDetection(smoothedCount);
            } else {
                resetFingerDetection();
            }
        } else {
            // No hand detected - clear history
            fingerCountHistory = [];
            currentFingerCount = 0;
            if (fingerCountDisplay) {
                fingerCountDisplay.textContent = '0 นิ้ว';
            }
            resetFingerDetection();
        }

        ctx.restore();
    } catch (error) {
        console.error('Error in onHandResults:', error);
        ctx.restore();
    }
}


function getSmoothedFingerCount() {
    if (fingerCountHistory.length === 0) return 0;
    
    // Count frequency of each finger count
    const frequency = {};
    fingerCountHistory.forEach(count => {
        frequency[count] = (frequency[count] || 0) + 1;
    });
    
    // Return the most frequent count
    let maxCount = 0;
    let maxFreq = 0;
    for (const [count, freq] of Object.entries(frequency)) {
        if (freq > maxFreq) {
            maxFreq = freq;
            maxCount = parseInt(count);
        }
    }
    
    return maxCount;
}

function countFingersFromLandmarks(landmarks) {
    if (!landmarks || landmarks.length < 21) {
        return 0;
    }
    
    // MediaPipe Hand landmarks indices
    const WRIST = 0;
    const THUMB_CMC = 1;
    const THUMB_MCP = 2;
    const THUMB_IP = 3;
    const THUMB_TIP = 4;
    const INDEX_FINGER_MCP = 5;
    const INDEX_FINGER_PIP = 6;
    const INDEX_FINGER_DIP = 7;
    const INDEX_FINGER_TIP = 8;
    const MIDDLE_FINGER_MCP = 9;
    const MIDDLE_FINGER_PIP = 10;
    const MIDDLE_FINGER_DIP = 11;
    const MIDDLE_FINGER_TIP = 12;
    const RING_FINGER_MCP = 13;
    const RING_FINGER_PIP = 14;
    const RING_FINGER_DIP = 15;
    const RING_FINGER_TIP = 16;
    const PINKY_MCP = 17;
    const PINKY_PIP = 18;
    const PINKY_DIP = 19;
    const PINKY_TIP = 20;
    
    let count = 0;

    // Thumb (compare x coordinates - thumb tip should be to the right of thumb IP when extended)
    const thumbTip = landmarks[THUMB_TIP];
    const thumbIP = landmarks[THUMB_IP];
    if (thumbTip.x > thumbIP.x) {
        count++;
    }

    // Index finger (compare y coordinates - tip should be above PIP when extended)
    const indexTip = landmarks[INDEX_FINGER_TIP];
    const indexPIP = landmarks[INDEX_FINGER_PIP];
    if (indexTip.y < indexPIP.y) {
        count++;
    }

    // Middle finger
    const middleTip = landmarks[MIDDLE_FINGER_TIP];
    const middlePIP = landmarks[MIDDLE_FINGER_PIP];
    if (middleTip.y < middlePIP.y) {
        count++;
    }

    // Ring finger
    const ringTip = landmarks[RING_FINGER_TIP];
    const ringPIP = landmarks[RING_FINGER_PIP];
    if (ringTip.y < ringPIP.y) {
        count++;
    }

    // Pinky
    const pinkyTip = landmarks[PINKY_TIP];
    const pinkyPIP = landmarks[PINKY_PIP];
    if (pinkyTip.y < pinkyPIP.y) {
        count++;
    }

    return count;
}

function handleFingerDetection(fingerCount) {
    if (!isDetectingFingers) {
        isDetectingFingers = true;
        detectedFingerCount = fingerCount;
        fingerDetectionStartTime = Date.now();
        statusText.textContent = `ชู ${fingerCount} นิ้ว...`;
        countdownDisplay.textContent = '';
    } else {
        // Check if same finger count is maintained
        if (fingerCount === detectedFingerCount) {
            const elapsed = (Date.now() - fingerDetectionStartTime) / 1000;
            const remaining = countdownTime - elapsed;

            if (remaining > 0) {
                countdownDisplay.textContent = Math.ceil(remaining);
                statusText.textContent = `ชู ${fingerCount} นิ้ว... (${Math.ceil(remaining)} วินาที)`;
            } else {
                // Time completed - activate mode
                activateModeByFingers(fingerCount);
                resetFingerDetection();
            }
        } else {
            // Finger count changed, reset
            resetFingerDetection();
        }
    }
}

function resetFingerDetection() {
    isDetectingFingers = false;
    detectedFingerCount = 0;
    fingerDetectionStartTime = null;
    countdownDisplay.textContent = '';
    fingerCountHistory = [];
    if (!countdownActive) {
        statusText.textContent = 'พร้อมตรวจจับนิ้ว';
    }
}

function activateModeByFingers(fingerCount) {
    countdownActive = true;
    countdownDisplay.textContent = '';
    
    if (fingerCount === 1) {
        // Mode 1 with default settings
        statusText.textContent = 'กำลังทำงานโหมด 1...';
        startModeFromCamera(1);
    } else if (fingerCount === 2) {
        statusText.textContent = 'กำลังทำงานโหมด 2...';
        startModeFromCamera(2);
    } else if (fingerCount === 3) {
        statusText.textContent = 'กำลังทำงานโหมด 3...';
        startModeFromCamera(3);
    } else if (fingerCount === 4) {
        statusText.textContent = 'กำลังทำงานโหมด 4...';
        startModeFromCamera(4);
    } else if (fingerCount === 5) {
        // Cancel
        statusText.textContent = 'ยกเลิกการทำงาน';
        stopMode();
        setTimeout(() => {
            statusText.textContent = 'พร้อมตรวจจับนิ้ว';
            countdownActive = false;
        }, 2000);
        return;
    }
}

function startModeFromCamera(mode) {
    // Use default settings for mode 1, or existing settings for other modes
    if (mode === 1) {
        // Use default settings
        const defaultSettings = {
            forwardDuration: 3,
            backwardDuration: 3,
            sets: 1
        };
        
        if (!modeSettings[1] || !modeSettings[1].forwardDuration) {
            modeSettings[1] = defaultSettings;
        }
    }

    selectedMode = mode;
    
    // Update mode info display
    const modeNames = {
        1: 'โหมด 1: วิ่งไปด้านหน้า → ถอยหลัง',
        2: 'โหมด 2',
        3: 'โหมด 3',
        4: 'โหมด 4'
    };
    
    if (modeInfo) {
        modeInfo.innerHTML = `
            <p><strong>โหมดที่เลือก:</strong> ${modeNames[mode]}</p>
            <p>กำลังทำงาน...</p>
        `;
    }
    
    // Start the mode
    if (isRunning) {
        stopMode();
        setTimeout(() => {
            startMode();
        }, 500);
    } else {
        startMode();
    }

    setTimeout(() => {
        countdownActive = false;
        if (!isRunning && statusText) {
            statusText.textContent = 'พร้อมตรวจจับนิ้ว';
        }
    }, 3000);
}

function toggleCamera() {
    if (cameraActive) {
        stopCamera();
    } else {
        startCamera();
    }
}

async function startCamera() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: {
                width: 640,
                height: 480,
                facingMode: 'user',
                frameRate: 30
            }
        });

        video.srcObject = stream;
        cameraContainer.style.display = 'block';
        cameraActive = true;
        toggleCameraBtn.innerHTML = '<span class="icon">📹</span> ปิดกล้อง';

        // Update countdown time from input
        countdownTime = parseInt(countdownDurationInput.value) || 3;

        // Set canvas size
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;

        // Wait for video to be ready
        const startProcessing = () => {
            if (!video || !canvas || !ctx) {
                console.error('Video, canvas, or ctx not available');
                return;
            }

            const videoWidth = video.videoWidth || 640;
            const videoHeight = video.videoHeight || 480;
            
            canvas.width = videoWidth;
            canvas.height = videoHeight;
            
            console.log('Starting hand tracking processing...', {
                videoWidth,
                videoHeight,
                canvasWidth: canvas.width,
                canvasHeight: canvas.height,
                handDetectorInitialized: !!handDetector
            });

            // Ensure handDetector is initialized
            if (!handDetector) {
                console.log('Hand detector not initialized, trying to initialize...');
                initializeHandTracking();
                // Wait a bit and try again
                setTimeout(() => {
                    if (handDetector) {
                        startProcessing();
                    } else {
                        if (statusText) {
                            statusText.textContent = '❌ ไม่สามารถโหลด Hand Detector ได้';
                        }
                    }
                }, 1000);
                return;
            }

            // Start camera with MediaPipe
            const CameraAvailable = typeof Camera !== 'undefined' || 
                                   typeof window.Camera !== 'undefined';
            
            if (CameraAvailable) {
                try {
                    const CameraClass = typeof Camera !== 'undefined' ? Camera : window.Camera;
                    camera = new CameraClass(video, {
                        onFrame: async () => {
                            if (handDetector && cameraActive && video.readyState >= 2) {
                                try {
                                    await handDetector.send({ image: video });
                                } catch (e) {
                                    console.error('Error sending frame:', e);
                                }
                            }
                        },
                        width: videoWidth,
                        height: videoHeight
                    });
                    camera.start();
                    console.log('Camera started with MediaPipe');
                } catch (error) {
                    console.error('Camera error:', error);
                    // Fallback: use requestAnimationFrame
                    startFallbackProcessing();
                }
            } else {
                console.log('MediaPipe Camera not available, using fallback');
                startFallbackProcessing();
            }
        };

        function startFallbackProcessing() {
            const processFrame = async () => {
                if (cameraActive && handDetector && video.readyState >= 2) {
                    try {
                        await handDetector.send({ image: video });
                    } catch (e) {
                        console.error('Error processing frame:', e);
                    }
                    if (cameraActive) {
                        requestAnimationFrame(processFrame);
                    }
                }
            };
            processFrame();
        }

        if (video.readyState >= 2) {
            startProcessing();
        } else {
            video.addEventListener('loadedmetadata', () => {
                console.log('Video metadata loaded');
                startProcessing();
            }, { once: true });
            
            video.addEventListener('loadeddata', () => {
                console.log('Video data loaded');
                if (video.readyState >= 2) {
                    startProcessing();
                }
            }, { once: true });
        }

        // Update status
        if (statusText) {
            if (handDetector) {
                statusText.textContent = 'พร้อมตรวจจับนิ้ว';
            } else {
                statusText.textContent = 'กำลังโหลด Hand Detector...';
                // Try to initialize again
                setTimeout(() => {
                    if (!handDetector) {
                        initializeHandTracking();
                    }
                }, 1000);
            }
        }
    } catch (error) {
        console.error('Error accessing camera:', error);
        showNotification('❌ ไม่สามารถเข้าถึงกล้องได้', 'error');
        if (statusText) {
            statusText.textContent = '❌ ไม่สามารถเข้าถึงกล้องได้';
        }
    }
}

function stopCamera() {
    // Stop camera
    if (camera) {
        camera.stop();
        camera = null;
    }

    // Stop animation frame
    if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
    }

    if (video.srcObject) {
        video.srcObject.getTracks().forEach(track => track.stop());
        video.srcObject = null;
    }

    cameraContainer.style.display = 'none';
    cameraActive = false;
    toggleCameraBtn.innerHTML = '<span class="icon">📹</span> เปิดกล้อง';
    
    resetFingerDetection();
    if (ctx && canvas) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
}

// Add CSS animations for notifications
const style = document.createElement('style');
style.textContent = `
    @keyframes slideInRight {
        from {
            transform: translateX(100%);
            opacity: 0;
        }
        to {
            transform: translateX(0);
            opacity: 1;
        }
    }
    @keyframes slideOutRight {
        from {
            transform: translateX(0);
            opacity: 1;
        }
        to {
            transform: translateX(100%);
            opacity: 0;
        }
    }
`;
document.head.appendChild(style);
