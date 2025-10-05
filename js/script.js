// Constants
const CREDENTIALS = {
    ambulance: { username: 'ambulance', password: 'ambulance' },
    traffic: { username: 'traffic', password: 'traffic' }
};

const ROUTES = [
    { id: 1, name: 'Route A: Main Street to Hospital', time: '15 min', traffic: 'Heavy' },
    { id: 2, name: 'Route B: Highway Express', time: '12 min', traffic: 'Medium' },
    { id: 3, name: 'Route C: Shortcut Through Downtown', time: '10 min', traffic: 'Light' }
];

const EMERGENCY_LEVELS = ['low', 'medium', 'high'];
const STORAGE_KEY = 'emergencyRequest';

// DOM Elements
const screens = {
    login: document.getElementById('login-screen'),
    ambulance: document.getElementById('ambulance-screen'),
    traffic: document.getElementById('traffic-screen')
};

const loginElements = {
    username: document.getElementById('username'),
    password: document.getElementById('password'),
    form: document.getElementById('login-form')
};

const ambulanceElements = {
    logoutBtn: document.getElementById('logout-btn'),
    routeItems: document.querySelectorAll('.route-item'),
    emergencyRadios: document.querySelectorAll('input[name="emergency-level"]'),
    selectedRouteDisplay: document.getElementById('selected-route-display'),
    submitRequestBtn: document.getElementById('submit-request-btn'),
    statusDisplay: document.getElementById('status-display')
};

const trafficElements = {
    // The traffic controller re-uses the global header logout button
    logoutBtn: document.getElementById('logout-btn'),
    // IDs in index.html
    requestDescription: document.getElementById('request-desc'),
    requestDetails: document.getElementById('request-details'),
    noRequest: document.getElementById('waiting-message'),
    trafficSelectedRoute: document.getElementById('traffic-selected-route'),
    trafficEmergencyLevel: document.getElementById('traffic-level-display'),
    clearRouteBtn: document.getElementById('clear-route-btn'),
    suggestRouteBtn: document.getElementById('suggest-route-btn'),
    optimizedRouteDisplay: document.getElementById('optimized-display'),
    trafficMapOverlay: document.getElementById('map-overlay'),
    trafficLevelOverlay: document.getElementById('level-overlay')
};

// State Variables
let currentUser  = null;
let selectedRoute = null;
let emergencyLevel = 'medium';
let routeStatus = 'pending'; // pending, cleared, optimized

// Utility Functions
function showScreen(screenKey) {
    // toggle active/hidden classes so screens behave consistently
    Object.keys(screens).forEach(key => {
        const screen = screens[key];
        if (!screen) return;
        screen.classList.remove('active');
        screen.classList.add('hidden');
    });
    const target = screens[screenKey];
    if (target) {
        target.classList.remove('hidden');
        target.classList.add('active');
        // If switching to ambulance or traffic screens, ensure map renders correctly
        setTimeout(() => {
            try {
                if (screenKey === 'ambulance' && typeof ambulanceMap !== 'undefined' && ambulanceMap) ambulanceMap.invalidateSize();
                if (screenKey === 'traffic' && typeof trafficMap !== 'undefined' && trafficMap) trafficMap.invalidateSize();
            } catch (err) {
                console.warn('Map invalidation skipped:', err);
            }
        }, 250);
    }
}

// Toast helper (non-blocking notifications)
function showToast(message, type = 'info', duration = 4000) {
    try {
        const container = document.getElementById('toast-container');
        if (!container) return console.log(message);
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.innerHTML = `<div class="icon"><i class="fa fa-info-circle"></i></div><div class="message">${message}</div><button class="close">&times;</button>`;
        container.appendChild(toast);
        const closeBtn = toast.querySelector('.close');
        closeBtn.addEventListener('click', () => { toast.remove(); });
        setTimeout(() => { toast.remove(); }, duration);
    } catch (err) { console.warn('showToast failed', err); }
}

// Leaflet map instances (initialized when DOM available)
let ambulanceMap = null;
let trafficMap = null;

function initMaps() {
    // Only run if Leaflet is loaded
    if (typeof L === 'undefined') return;

    if (!ambulanceMap && document.getElementById('ambulance-map')) {
        ambulanceMap = L.map('ambulance-map', { zoomControl: true }).setView([37.7749, -122.4194], 13);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap contributors'
        }).addTo(ambulanceMap);
        L.marker([37.7749, -122.4194]).addTo(ambulanceMap).bindPopup('Hospital').openPopup();
    }

    if (!trafficMap && document.getElementById('traffic-map')) {
        trafficMap = L.map('traffic-map', { zoomControl: true }).setView([37.7749, -122.4194], 13);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap contributors'
        }).addTo(trafficMap);
        // Add sample congestion markers
        L.circle([37.7799, -122.4294], { radius: 200, color: 'red', fillOpacity: 0.3 }).addTo(trafficMap).bindPopup('Heavy traffic area');
    }
}

function setLoading(btn, isLoading) {
    btn.disabled = isLoading;
    btn.textContent = isLoading ? 'Loading...' : btn.textContent.replace('Loading...', btn.dataset.originalText || 'Submit');
    if (!btn.dataset.originalText) btn.dataset.originalText = btn.textContent;
}

function getOptimizedRoute(level) {
    switch (level) {
        case 'high': return 'Route C: Shortcut Through Downtown (Emergency Lane Activated)';
        case 'medium': return 'Route B: Highway Express (Priority Lane)';
        case 'low': return 'Route A: Main Street (Normal Priority)';
        default: return 'Route A: Main Street (Normal Priority)';
    }
}

function updateStatus(message, type = 'yellow') {
    const statusEl = ambulanceElements.statusDisplay || trafficElements.optimizedRouteDisplay;
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.className = `status-message ${type}`;
    statusEl.style.display = 'block';
}

// Login/Logout Functions
function handleLogin() {
    const username = (loginElements.username && loginElements.username.value || '').trim();
    const password = (loginElements.password && loginElements.password.value || '').trim();

    console.debug('[login] attempt', { username, password });

    if (username === CREDENTIALS.ambulance.username && password === CREDENTIALS.ambulance.password) {
        currentUser  = 'ambulance';
        showScreen('ambulance');
        loginElements.username.value = '';
        loginElements.password.value = '';
        loadAmbulanceState();
        const headerTitle = document.getElementById('header-title');
        if (headerTitle) headerTitle.textContent = 'Ambulance Console';
        const header = document.getElementById('header');
        if (header) { header.classList.remove('hidden'); header.classList.add('active'); }
    } else if (username === CREDENTIALS.traffic.username && password === CREDENTIALS.traffic.password) {
        currentUser  = 'traffic';
        showScreen('traffic');
        loadTrafficState();
        const headerTitle = document.getElementById('header-title');
        if (headerTitle) headerTitle.textContent = 'Traffic Control Console';
        const header = document.getElementById('header');
        if (header) { header.classList.remove('hidden'); header.classList.add('active'); }
    } else {
        showToast('Invalid credentials. Use "ambulance/ambulance" or "traffic/traffic"', 'error');
    }
}

function handleLogout() {
    currentUser  = null;
    selectedRoute = null;
    emergencyLevel = 'medium';
    routeStatus = 'pending';
    localStorage.removeItem(STORAGE_KEY);
    showScreen('login');
}

// Ambulance Interface Functions
function loadAmbulanceState() {
    // Load from localStorage if exists
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved) {
        selectedRoute = ROUTES.find(r => r.id === saved.routeId) || null;
        emergencyLevel = saved.level || 'medium';
        routeStatus = saved.status || 'pending';

        // Update UI
        if (selectedRoute) {
            ambulanceElements.selectedRouteDisplay.textContent = selectedRoute.name;
            ambulanceElements.submitRequestBtn.disabled = false;
            document.querySelector(`.route-item[data-route-id="${selectedRoute.id}"]`).classList.add('selected');
        }
        document.querySelector(`input[value="${emergencyLevel}"]`).checked = true;

        if (routeStatus !== 'pending') {
            updateStatus(
                routeStatus === 'cleared' ? 'Route Cleared by Traffic Control' : 'Optimized Route Provided',
                routeStatus === 'cleared' ? 'green' : 'blue'
            );
            if (saved.optimizedRoute) {
                updateStatus(`Optimized Route: ${saved.optimizedRoute}`, 'blue');
            }
        }
    }
}

function handleRouteSelect(event) {
    const routeId = parseInt(event.currentTarget.dataset.routeId);
    selectedRoute = ROUTES.find(r => r.id === routeId);
    ambulanceElements.selectedRouteDisplay.textContent = selectedRoute.name;
    ambulanceElements.submitRequestBtn.disabled = false;

    // Update visual selection
    document.querySelectorAll('.route-item').forEach(item => item.classList.remove('selected'));
    event.currentTarget.classList.add('selected');
}

function handleEmergencyLevelChange(event) {
    emergencyLevel = event.target.value;
}

function submitEmergencyRequest() {
    if (!selectedRoute) {
        showToast('Please select a route first', 'error');
        return;
    }

    setLoading(ambulanceElements.submitRequestBtn, true);
    updateStatus('Emergency request sent to traffic control. Processing...', 'yellow');

    // Simulate processing delay
    setTimeout(() => {
        const requestData = {
            routeId: selectedRoute.id,
            level: emergencyLevel,
            status: 'pending',
            timestamp: new Date().toISOString()
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(requestData));
        setLoading(ambulanceElements.submitRequestBtn, false);
        updateStatus(`Request submitted successfully. Level: ${emergencyLevel.toUpperCase()}`, 'green');
        showToast(`Emergency request sent to traffic control. Level: ${emergencyLevel.toUpperCase()}`, 'success');
    }, 2000);
}

// Traffic Controller Interface Functions
function loadTrafficState() {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && saved.status === 'pending') {
        const route = ROUTES.find(r => r.id === saved.routeId);
        if (route) {
            trafficElements.requestDescription.textContent = 'Ambulance has requested route clearance';
            trafficElements.noRequest.style.display = 'none';
            trafficElements.requestDetails.style.display = 'block';

            trafficElements.trafficSelectedRoute.textContent = route.name;
            trafficElements.trafficEmergencyLevel.textContent = saved.level.toUpperCase();
            trafficElements.trafficEmergencyLevel.className = `emergency-level-display ${saved.level}`;
            
            // Show map overlays
            trafficElements.trafficMapOverlay.style.display = 'block';
            trafficElements.trafficMapOverlay.textContent = `Emergency Route: ${route.name}`;
            trafficElements.trafficLevelOverlay.style.display = 'block';
            trafficElements.trafficLevelOverlay.textContent = `Level: ${saved.level.toUpperCase()}`;
        }
    } else {
        trafficElements.requestDescription.textContent = 'No active emergency requests';
        trafficElements.noRequest.style.display = 'block';
        trafficElements.requestDetails.style.display = 'none';
        trafficElements.trafficMapOverlay.style.display = 'none';
        trafficElements.trafficLevelOverlay.style.display = 'none';
    }
}

function clearRoute() {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved) return;

    saved.status = 'cleared';
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));

    showToast('Route cleared and traffic redirected', 'success');
    trafficElements.requestDescription.textContent = 'Route cleared - Monitoring active';
    updateStatus('Route Cleared: Traffic redirected for emergency passage', 'green');

    // Update ambulance side (simulate notification)
    if (ambulanceElements.statusDisplay) {
        updateStatus('Route Cleared by Traffic Control', 'green');
    }
}

function suggestOptimizedRoute() {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved) return;

    const optimized = getOptimizedRoute(saved.level);
    saved.status = 'optimized';
    saved.optimizedRoute = optimized;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));

    showToast(`Optimized route suggested: ${optimized}`, 'info');
    trafficElements.requestDescription.textContent = 'Optimized route provided to ambulance';
    trafficElements.optimizedRouteDisplay.textContent = `Optimized Route: ${optimized}`;
    trafficElements.optimizedRouteDisplay.style.display = 'block';

    // Update ambulance side (simulate notification)
    if (ambulanceElements.statusDisplay) {
        updateStatus(`Optimized Route Provided: ${optimized}`, 'blue');
    }
}

// Event Listeners
// Login: listen to form submit (prevents default form POST and handles Enter key)
if (loginElements.form) {
    loginElements.form.addEventListener('submit', (e) => {
        e.preventDefault();
        handleLogin();
    });
} else {
    // fallback: try to find a submit button if form isn't present
    const fallbackBtn = document.getElementById('login-btn') || document.querySelector('#login-form button[type="submit"]');
    if (fallbackBtn) fallbackBtn.addEventListener('click', (e) => { e.preventDefault(); handleLogin(); });
}

// Ambulance
if (ambulanceElements.logoutBtn) ambulanceElements.logoutBtn.addEventListener('click', handleLogout);
if (ambulanceElements.routeItems && ambulanceElements.routeItems.length) ambulanceElements.routeItems.forEach(item => item.addEventListener('click', handleRouteSelect));
if (ambulanceElements.emergencyRadios && ambulanceElements.emergencyRadios.length) ambulanceElements.emergencyRadios.forEach(radio => radio.addEventListener('change', handleEmergencyLevelChange));
if (ambulanceElements.submitRequestBtn) ambulanceElements.submitRequestBtn.addEventListener('click', submitEmergencyRequest);

// Traffic
if (trafficElements.logoutBtn) trafficElements.logoutBtn.addEventListener('click', handleLogout);
if (trafficElements.clearRouteBtn) trafficElements.clearRouteBtn.addEventListener('click', clearRoute);
if (trafficElements.suggestRouteBtn) trafficElements.suggestRouteBtn.addEventListener('click', suggestOptimizedRoute);

// Google Maps iframe toggles
function showGoogleMap(kind) {
    if (kind === 'ambulance') {
        const i = document.getElementById('ambulance-google-iframe');
        const lm = document.getElementById('ambulance-map');
        if (!i) return;
        i.classList.remove('hidden');
        if (lm) lm.style.display = 'none';
    }
    if (kind === 'traffic') {
        const i = document.getElementById('traffic-google-iframe');
        const lm = document.getElementById('traffic-map');
        if (!i) return;
        i.classList.remove('hidden');
        if (lm) lm.style.display = 'none';
    }
}

function hideGoogleMap(kind) {
    if (kind === 'ambulance') {
        const i = document.getElementById('ambulance-google-iframe');
        const lm = document.getElementById('ambulance-map');
        if (!i) return;
        i.classList.add('hidden');
        if (lm) lm.style.display = 'block';
        if (ambulanceMap) setTimeout(() => ambulanceMap.invalidateSize(), 200);
    }
    if (kind === 'traffic') {
        const i = document.getElementById('traffic-google-iframe');
        const lm = document.getElementById('traffic-map');
        if (!i) return;
        i.classList.add('hidden');
        if (lm) lm.style.display = 'block';
        if (trafficMap) setTimeout(() => trafficMap.invalidateSize(), 200);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const ambBtn = document.getElementById('ambulance-google-btn');
    const trafBtn = document.getElementById('traffic-google-btn');
    if (ambBtn) {
        ambBtn.addEventListener('click', () => {
            const iframe = document.getElementById('ambulance-google-iframe');
            if (iframe && iframe.classList.contains('hidden')) showGoogleMap('ambulance');
            else hideGoogleMap('ambulance');
        });
    }
    if (trafBtn) {
        trafBtn.addEventListener('click', () => {
            const iframe = document.getElementById('traffic-google-iframe');
            if (iframe && iframe.classList.contains('hidden')) showGoogleMap('traffic');
            else hideGoogleMap('traffic');
        });
    }
});

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    showScreen('login');
    console.log('Emergency Coordinator System Loaded');
    // Initialize maps (if Leaflet is loaded)
    try { initMaps(); } catch (e) { console.warn('initMaps failed', e); }
});

// Optional: Handle browser back/forward (preserve state)
window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
        if (currentUser  === 'ambulance') loadAmbulanceState();
        else if (currentUser  === 'traffic') loadTrafficState();
    }
});

// Traffic light control logic
const TRAFFIC_LIGHTS_KEY = 'trafficLightsState';

function loadTrafficLightsState() {
    try {
        const raw = localStorage.getItem(TRAFFIC_LIGHTS_KEY);
        return raw ? JSON.parse(raw) : { 1: 'red', 2: 'red', 3: 'red' };
    } catch (e) { return { 1: 'red', 2: 'red', 3: 'red' }; }
}

function saveTrafficLightsState(state) {
    localStorage.setItem(TRAFFIC_LIGHTS_KEY, JSON.stringify(state));
}

function applyTrafficLightsState() {
    const state = loadTrafficLightsState();
    [1,2,3].forEach(i => {
        const el = document.getElementById(`tl-indicator-${i}`);
        if (!el) return;
        el.classList.remove('red','yellow','green');
        el.classList.add(state[i]);
    });
}

function toggleTrafficLight(i) {
    const state = loadTrafficLightsState();
    const next = state[i] === 'red' ? 'green' : (state[i] === 'green' ? 'yellow' : 'red');
    state[i] = next;
    saveTrafficLightsState(state);
    applyTrafficLightsState();

    // If any light becomes green, auto-clear pending emergency requests
    if (next === 'green') {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
        if (saved && saved.status === 'pending') {
            saved.status = 'cleared';
            localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
            // update UI for traffic and ambulance
            loadTrafficState();
            if (ambulanceElements.statusDisplay) updateStatus('Route Cleared by Traffic Control (via signal)', 'green');
            showToast('Traffic light turned GREEN - pending emergency route cleared', 'success');
        }
    }
}

// Wire traffic light toggle buttons
document.addEventListener('DOMContentLoaded', () => {
    applyTrafficLightsState();
    [1,2,3].forEach(i => {
        const btn = document.getElementById(`tl-toggle-${i}`);
        if (!btn) return;
        btn.addEventListener('click', () => toggleTrafficLight(i));
    });
});

// -----------------------
// Real-time Simulation & Dashboard (client-side)
// -----------------------

// Simulated ambulances (will move along route polylines)
const SIM_STATE_KEY = 'simState';
let simInterval = null;
let simAmbulanceMarkers = [];
let simPolylines = [];

function seedSimState() {
    // Create one simulated ambulance route between two points near the map center
    const route = [ [37.7749, -122.4194], [37.7815, -122.4050], [37.7880, -122.4000] ];
    const ambulance = { id: 'AMB-1', route, idx: 0, speed: 0.0005, timestamp: Date.now() };
    const state = { ambulances: [ambulance], analytics: { requestsHandled: 0, avgResponseTime: 0 }, trafficDensity: [] };
    localStorage.setItem(SIM_STATE_KEY, JSON.stringify(state));
    return state;
}

function getSimState() {
    try { return JSON.parse(localStorage.getItem(SIM_STATE_KEY)) || seedSimState(); } catch (e) { return seedSimState(); }
}

function saveSimState(s) { localStorage.setItem(SIM_STATE_KEY, JSON.stringify(s)); }

function startSimulation() {
    if (simInterval) return;
    simInterval = setInterval(simulationTick, 1000);
    showToast('Simulation started', 'info');
}

function stopSimulation() {
    if (!simInterval) return;
    clearInterval(simInterval);
    simInterval = null;
    showToast('Simulation stopped', 'info');
}

function simulationTick() {
    const state = getSimState();
    state.ambulances.forEach(a => {
        // simple move along route
        a.idx += a.speed;
        if (a.idx >= state.ambulances[0].route.length - 1) a.idx = state.ambulances[0].route.length - 1;
    });
    saveSimState(state);
    renderSim(state);
}

function renderSim(state) {
    // Update ambulance markers
    if (typeof L === 'undefined') return;
    // clear existing markers
    simAmbulanceMarkers.forEach(m => m.remove()); simAmbulanceMarkers = [];
    simPolylines.forEach(p => p.remove()); simPolylines = [];

    state.ambulances.forEach(a => {
        const route = a.route.map((p, i) => p);
        const latlng = interpolateRoute(route, a.idx);
        const marker = L.marker(latlng, { title: a.id, icon: L.divIcon({ className: 'ambulance-marker', html: '<i class="fa fa-ambulance"></i>', iconSize: [24,24] }) }).addTo(ambulanceMap);
        marker.bindPopup(`${a.id} — ETA: ${predictETA(a)} min`);
        simAmbulanceMarkers.push(marker);

        // draw polyline
        const poly = L.polyline(route, { color: '#ff7800', weight: 4, opacity: 0.6 }).addTo(ambulanceMap);
        simPolylines.push(poly);
    });

    // Update notification area
    const notifList = document.getElementById('notifications-list');
    if (notifList) {
        notifList.innerHTML = '';
        const entries = [ `Simulation tick: ${new Date().toLocaleTimeString()}` ];
        entries.slice(0,10).forEach(e => {
            const li = document.createElement('li'); li.textContent = e; notifList.appendChild(li);
        });
    }
    // Update analytics
    const analytics = document.getElementById('analytics-summary');
    if (analytics) analytics.textContent = `Requests handled: ${state.analytics.requestsHandled} — Avg response: ${state.analytics.avgResponseTime || 0} min`;
}

function interpolateRoute(route, idx) {
    // idx is float index between points. If idx=0 -> route[0]. If idx=1.5 -> halfway between route[1] and route[2]
    const base = Math.floor(idx);
    const t = idx - base;
    const a = route[base] || route[route.length-1];
    const b = route[base+1] || route[route.length-1];
    const lat = a[0] + (b[0]-a[0]) * t;
    const lng = a[1] + (b[1]-a[1]) * t;
    return [lat, lng];
}

function predictETA(a) {
    // crude ETA: remaining segments * 2 min
    const remaining = Math.max(0, (a.route.length - 1) - Math.floor(a.idx));
    return remaining * 2;
}

// Activate Green Corridor: set traffic lights along the ambulance route to green (simulated)
function activateGreenCorridor() {
    const state = getSimState();
    if (!state.ambulances || state.ambulances.length === 0) { showToast('No ambulances to prioritize', 'error'); return; }
    const amb = state.ambulances[0];
    // For simulation, just set all lights to green
    const lights = {1:'green',2:'green',3:'green'};
    saveTrafficLightsState(lights);
    applyTrafficLightsState();
    showToast('Green Corridor Activated (simulated)', 'success');
    // mark analytics
    state.analytics.requestsHandled = (state.analytics.requestsHandled || 0) + 1;
    saveSimState(state);
    renderSim(state);
}

// Wire dashboard controls
document.addEventListener('DOMContentLoaded', () => {
    const actBtn = document.getElementById('activate-green-corridor');
    if (actBtn) actBtn.addEventListener('click', activateGreenCorridor);
    // Start sim automatically
    try { startSimulation(); } catch (e) { console.warn(e); }
    renderSim(getSimState());
});

// Additional Traffic Control UI wiring
document.addEventListener('DOMContentLoaded', ()=>{
    // Populate intersection select
    const select = document.getElementById('intersection-select');
    function refreshIntersectionOptions(){
        if (!select) return;
        const list = loadIntersections();
        select.innerHTML = '';
        list.forEach(i=>{
            const o = document.createElement('option'); o.value = i.id; o.textContent = `${i.id} — ${i.mode.toUpperCase()}`; select.appendChild(o);
        });
    }
    refreshIntersectionOptions();

    const btnRed = document.getElementById('btn-red');
    const btnYellow = document.getElementById('btn-yellow');
    const btnGreen = document.getElementById('btn-green');
    const modeToggleBtn = document.getElementById('mode-toggle');
    const actCorridorTraffic = document.getElementById('activate-green-corridor-traffic');
    const pauseBtn = document.getElementById('btn-pause-signals');
    const resetBtn = document.getElementById('btn-reset-signals');
    const timerDisplay = document.getElementById('selected-timer');
    const aiSuggestion = document.getElementById('ai-suggestion');

    function getSelectedIntersectionId(){ return select ? select.value : null; }

    if (btnRed) btnRed.addEventListener('click', ()=>{ const id=getSelectedIntersectionId(); if (id) setIntersectionState(id,'red'); });
    if (btnYellow) btnYellow.addEventListener('click', ()=>{ const id=getSelectedIntersectionId(); if (id) setIntersectionState(id,'yellow'); });
    if (btnGreen) btnGreen.addEventListener('click', ()=>{ const id=getSelectedIntersectionId(); if (id) setIntersectionState(id,'green'); });

    if (modeToggleBtn) modeToggleBtn.addEventListener('click', ()=>{
        const id = getSelectedIntersectionId(); if (!id) return; toggleMode(id); refreshIntersectionOptions();
        modeToggleBtn.textContent = `Mode: ${loadIntersections().find(x=>x.id===id).mode === 'auto' ? 'Auto' : 'Manual'}`;
    });

    if (actCorridorTraffic) actCorridorTraffic.addEventListener('click', ()=>{
        // reuse existing activateGreenCorridor but show a toast for Traffic view
        activateGreenCorridor(); showToast('Green corridor activated from Traffic Console','success');
    });

    if (pauseBtn) pauseBtn.addEventListener('click', ()=>{
        // Pause: set all intersections to yellow (simulated)
        const list = loadIntersections(); list.forEach(i=> i.state='yellow'); saveIntersections(list); renderIntersections(); showToast('All signals paused (set to YELLOW)','info');
    });

    if (resetBtn) resetBtn.addEventListener('click', ()=>{
        // reset to defaults
        const list = loadIntersections(); list.forEach(i=>{ i.state='red'; i.mode='auto'; }); saveIntersections(list); renderIntersections(); refreshIntersectionOptions(); showToast('Signals reset to default (RED, Auto)','info');
    });

    // update timer display periodically from intersection state
    setInterval(()=>{
        const id = getSelectedIntersectionId(); if (!id || !timerDisplay) return; const item = loadIntersections().find(x=>x.id===id); if (!item) return; timerDisplay.textContent = item.timer ? `${item.timer}s` : '--s';
        // AI suggestion mock: if any ambulance is nearby, show suggestion
        if (aiSuggestion) {
            const s = getSimState(); if (s && s.ambulances && s.ambulances.length){
                const amb = s.ambulances[0]; const pos = interpolateRoute(amb.route, amb.idx); const list = loadIntersections(); const near = list.find(i=> Math.hypot(i.lat-pos[0], i.lng-pos[1]) < 0.006);
                if (near) aiSuggestion.textContent = `AI recommends: Set ${near.id} GREEN — ambulance nearby`;
                else aiSuggestion.textContent = 'AI: No suggestions';
            }
        }
    },1000);
});

// -----------------------
// Intersections & Signal Control
// -----------------------

const INTERSECTIONS_KEY = 'intersectionsState';
let intersectionMarkers = [];

function seedIntersections() {
    const list = [
        { id: 'J1', lat: 37.7775, lng: -122.4194, state: 'red', timer: 30, mode: 'auto' },
        { id: 'J2', lat: 37.7810, lng: -122.4120, state: 'red', timer: 25, mode: 'auto' },
        { id: 'J3', lat: 37.7860, lng: -122.4055, state: 'red', timer: 20, mode: 'auto' }
    ];
    localStorage.setItem(INTERSECTIONS_KEY, JSON.stringify(list));
    return list;
}

function loadIntersections() {
    try { return JSON.parse(localStorage.getItem(INTERSECTIONS_KEY)) || seedIntersections(); } catch (e) { return seedIntersections(); }
}

function saveIntersections(list) { localStorage.setItem(INTERSECTIONS_KEY, JSON.stringify(list)); }

function renderIntersections() {
    const list = loadIntersections();
    if (typeof L === 'undefined' || !ambulanceMap) return;
    // remove old
    intersectionMarkers.forEach(m => m.remove()); intersectionMarkers = [];

    list.forEach(i => {
        const color = i.state === 'red' ? 'rgba(255,77,109,0.9)' : (i.state === 'green' ? 'rgba(30,255,122,0.9)' : 'rgba(255,209,102,0.9)');
        const circle = L.circle([i.lat, i.lng], { radius: 60, color, fillColor: color, fillOpacity: 0.35 }).addTo(ambulanceMap);
        circle.bindPopup(`${i.id} — ${i.state.toUpperCase()}`);
        intersectionMarkers.push(circle);
    });
    renderSignalControls();
}

function renderSignalControls() {
    const panel = document.getElementById('ai-panel');
    if (!panel) return;
    const list = loadIntersections();
    // Clear existing control rows
    let controls = document.getElementById('signal-controls');
    if (!controls) {
        controls = document.createElement('div'); controls.id = 'signal-controls'; controls.style.marginTop = '0.75rem'; panel.appendChild(controls);
    }
    controls.innerHTML = '';
    list.forEach(i => {
        const row = document.createElement('div'); row.className = 'signal-row';
        row.innerHTML = `<div style="display:flex;align-items:center;gap:8px"><strong>${i.id}</strong><div class="light-indicator ${i.state}"></div></div>`;
        const btnRed = document.createElement('button'); btnRed.className='btn btn-outline'; btnRed.textContent='Red'; btnRed.addEventListener('click',()=> setIntersectionState(i.id,'red'));
        const btnGreen = document.createElement('button'); btnGreen.className='btn btn-outline'; btnGreen.textContent='Green'; btnGreen.addEventListener('click',()=> setIntersectionState(i.id,'green'));
        const btnYellow = document.createElement('button'); btnYellow.className='btn btn-outline'; btnYellow.textContent='Yellow'; btnYellow.addEventListener('click',()=> setIntersectionState(i.id,'yellow'));
        const modeToggle = document.createElement('button'); modeToggle.className='btn btn-secondary'; modeToggle.textContent = i.mode === 'auto' ? 'Auto' : 'Manual'; modeToggle.addEventListener('click',()=> toggleMode(i.id));
        const timer = document.createElement('span'); timer.style.marginLeft='8px'; timer.textContent = `${i.timer}s`;
        const wrapper = document.createElement('div'); wrapper.style.display='flex'; wrapper.style.gap='6px'; wrapper.style.marginTop='8px'; wrapper.appendChild(btnRed); wrapper.appendChild(btnGreen); wrapper.appendChild(btnYellow); wrapper.appendChild(modeToggle); wrapper.appendChild(timer);
        row.appendChild(wrapper);
        controls.appendChild(row);
    });
}

function setIntersectionState(id, state) {
    const list = loadIntersections();
    const item = list.find(x=>x.id===id); if (!item) return;
    item.state = state; saveIntersections(list); renderIntersections(); showToast(`${id} set to ${state.toUpperCase()}`,'info');
}

function toggleMode(id) {
    const list = loadIntersections(); const item = list.find(x=>x.id===id); if(!item) return; item.mode = item.mode==='auto' ? 'manual' : 'auto'; saveIntersections(list); renderIntersections(); renderSignalControls();
}

// AI Assist: basic simulation that sets green where ambulance is approaching
let AI_ASSIST = false;
function setAIAssist(enabled) { AI_ASSIST = enabled; document.getElementById('ai-indicator').textContent = enabled ? '🟢 Active' : '🔴 Manual'; showToast(`AI Assist ${enabled ? 'enabled' : 'disabled'}`,'info'); }

// simple periodic AI check
setInterval(()=>{
    if (!AI_ASSIST) return;
    const state = getSimState(); if (!state || !state.ambulances) return;
    const amb = state.ambulances[0]; const pos = interpolateRoute(amb.route, amb.idx);
    const list = loadIntersections();
    // If ambulance within 0.005 degrees (~500m) of an intersection, set it green
    list.forEach(i=>{
        const d = Math.hypot(i.lat - pos[0], i.lng - pos[1]);
        if (d < 0.005) setIntersectionState(i.id,'green');
    });
}, 2000);

// ensure intersections render after maps init
document.addEventListener('DOMContentLoaded',()=>{ setTimeout(()=>renderIntersections(),500); });

// Topbar clock
function updateTopbarTime() {
    const el = document.getElementById('topbar-time');
    if (!el) return; el.textContent = new Date().toLocaleTimeString();
}
setInterval(updateTopbarTime,1000); updateTopbarTime();

// Click AI indicator to toggle AI Assist
document.addEventListener('DOMContentLoaded', ()=>{
    const aiEl = document.getElementById('ai-indicator');
    if (!aiEl) return;
    aiEl.style.cursor = 'pointer';
    aiEl.addEventListener('click', ()=>{ setAIAssist(!AI_ASSIST); aiEl.textContent = AI_ASSIST ? '🟢 Active' : '🔴 Manual'; });
});
