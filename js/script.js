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

// In-memory rate-limiting for simulation notifications (not persisted)
const _lastNotifAt = {};

function _now() { return Date.now(); }
function _shouldNotify(key, ms = 30000) { const last = _lastNotifAt[key] || 0; if (_now() - last > ms) { _lastNotifAt[key] = _now(); return true; } return false; }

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
        // For ambulance user we do NOT show notifications/analytics in the bottom panel
        // (Traffic operators will see notifications/tasks). Ensure bottom panel remains hidden for ambulance.
        const bottom = document.getElementById('bottom-panel'); if (bottom) { bottom.classList.add('hidden'); bottom.setAttribute('aria-hidden', 'true'); }
    } else if (username === CREDENTIALS.traffic.username && password === CREDENTIALS.traffic.password) {
        currentUser  = 'traffic';
        showScreen('traffic');
        loadTrafficState();
        const headerTitle = document.getElementById('header-title');
        if (headerTitle) headerTitle.textContent = 'Traffic Control Console';
        const header = document.getElementById('header');
        if (header) { header.classList.remove('hidden'); header.classList.add('active'); }
        // show bottom analytics/notifications
        const bottom2 = document.getElementById('bottom-panel'); if (bottom2) { bottom2.classList.remove('hidden'); bottom2.removeAttribute('aria-hidden'); }
        // Render notifications/tasks only for traffic user
        renderNotifications(); renderTaskList();
        // Setup traffic live dashboard (requests, ambulances, AI insights)
        try { setupTrafficLiveDashboard(); } catch (e) { console.warn('setupTrafficLiveDashboard failed', e); }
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
    // hide bottom analytics/notifications
    const bottom = document.getElementById('bottom-panel'); if (bottom) { bottom.classList.add('hidden'); bottom.setAttribute('aria-hidden', 'true'); }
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

// Auto-approve (auto-clear) setting for Traffic Controller
const TRAFFIC_AUTO_APPROVE_KEY = 'traffic_auto_approve';

function loadTrafficAutoApprove() {
    try { return JSON.parse(localStorage.getItem(TRAFFIC_AUTO_APPROVE_KEY)) === true; } catch (e) { return false; }
}

function saveTrafficAutoApprove(val) {
    try { localStorage.setItem(TRAFFIC_AUTO_APPROVE_KEY, JSON.stringify(!!val)); } catch (e) { /* ignore */ }
}

// Helper to auto-clear a pending emergency request (used by auto-approve)
function autoClearPendingRequest(reason = 'Auto-approved by Traffic Console') {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || saved.status !== 'pending') return false;
    saved.status = 'cleared';
    saved.clearedBy = 'auto-approve';
    saved.clearedAt = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));

    // Update UI
    loadTrafficState();
    if (ambulanceElements.statusDisplay) updateStatus('Route Cleared by Traffic Control (auto-approved)', 'green');
    showToast(`Emergency request auto-approved and cleared (${reason})`, 'success');
    // Structured notification for traffic operators
    pushNotification({ title: 'Auto-approve', text: `Emergency request auto-approved and cleared (${reason})`, type: 'success', source: 'auto-approve' });

    // Update analytics quick stat if exists
    try {
        const s = getSimState();
        if (s && s.analytics) { s.analytics.requestsHandled = (s.analytics.requestsHandled || 0) + 1; saveSimState(s); }
    } catch (e) { /* ignore */ }

    return true;
}

// -----------------------
// Traffic Controller Auto Control (task queue + auto-run)
// -----------------------
const TASKS_KEY = 'traffic_tasks';
const NOTIF_KEY = 'ec_notifications';

function seedTasks() {
    const list = [
        { id: 'T1', title: 'Clear intersection J1', status: 'pending' },
        { id: 'T2', title: 'Deploy mobile signal unit', status: 'pending' },
        { id: 'T3', title: 'Open priority lane on Route B', status: 'pending' },
        { id: 'T4', title: 'Broadcast alert to nearby vehicles', status: 'pending' }
    ];
    localStorage.setItem(TASKS_KEY, JSON.stringify(list));
    return list;
}

function loadTasks() { try { return JSON.parse(localStorage.getItem(TASKS_KEY)) || seedTasks(); } catch (e) { return seedTasks(); } }
function saveTasks(t) { try { localStorage.setItem(TASKS_KEY, JSON.stringify(t)); } catch (e) {} }

function renderTaskList() {
    const container = document.getElementById('traffic-task-list');
    if (!container) return;
    const list = loadTasks();
    container.innerHTML = '';
    list.forEach(task => {
        const el = document.createElement('div'); el.className = 'task-row'; el.style.display='flex'; el.style.justifyContent='space-between'; el.style.alignItems='center'; el.style.padding='6px 8px'; el.style.borderRadius='6px'; el.style.background='rgba(255,255,255,0.02)';
        const left = document.createElement('div'); left.innerHTML = `<strong>${task.title}</strong><div style="font-size:0.8rem;color:#9fb7dd">${task.id} • ${task.status}</div>`;
        const right = document.createElement('div');
        const btn = document.createElement('button'); btn.className='btn btn-outline'; btn.textContent = task.status === 'pending' ? 'Run' : (task.status === 'in-progress' ? 'Running...' : 'Done');
        if (task.status !== 'pending') btn.disabled = true;
        btn.addEventListener('click', ()=> { runTask(task.id); });
        right.appendChild(btn);
        el.appendChild(left); el.appendChild(right);
        container.appendChild(el);
    });
}

function loadNotifications() { try { return JSON.parse(localStorage.getItem(NOTIF_KEY)) || []; } catch (e) { return []; } }
function saveNotifications(list) { try { localStorage.setItem(NOTIF_KEY, JSON.stringify(list)); } catch (e) {} }

function pushNotification(payload) {
    // Only traffic users should create or see notifications in this demo
    if (currentUser !== 'traffic') return;

    // Accept either string or an object
    let obj = {};
    if (typeof payload === 'string') {
        obj = { title: 'Update', text: payload, type: 'info', source: 'system' };
    } else if (typeof payload === 'object' && payload !== null) {
        obj = Object.assign({ title: 'Update', text: '', type: 'info', source: 'system' }, payload);
    } else {
        return;
    }

    const list = loadNotifications();
    const entry = {
        id: `N${Date.now()}`,
        title: obj.title || 'Update',
        text: obj.text || '',
        type: obj.type || 'info', // info | success | warn | critical
        source: obj.source || 'system',
        ts: new Date().toISOString()
    };
    list.unshift(entry);
    saveNotifications(list.slice(0,50));
    renderNotifications();
}

function renderNotifications() {
    const ul = document.getElementById('notifications-list');
    if (!ul) return;
    const list = loadNotifications();
    ul.innerHTML = '';

    list.forEach(n => {
        const li = document.createElement('li'); li.className = 'notification-item'; li.style.padding = '8px'; li.style.borderBottom = '1px solid rgba(255,255,255,0.03)';

        // small icon by type
        const icon = document.createElement('span'); icon.className = 'notif-icon'; icon.style.marginRight = '8px';
        icon.style.display = 'inline-block'; icon.style.width = '28px'; icon.style.textAlign = 'center'; icon.style.fontSize = '1.05rem';
        switch ((n.type || 'info')) {
            case 'success': icon.textContent = '✅'; break;
            case 'warn': icon.textContent = '⚠️'; break;
            case 'critical': icon.textContent = '⛔'; break;
            default: icon.textContent = 'ℹ️'; break;
        }

        const main = document.createElement('div'); main.style.display = 'inline-block'; main.style.verticalAlign = 'top'; main.style.maxWidth = '88%';
        const title = document.createElement('div'); title.innerHTML = `<strong style="color:#e6f2ff">${n.title || 'Update'}</strong> <small style="color:#9fb7dd;margin-left:6px">${new Date(n.ts).toLocaleTimeString()}</small>`;
        const body = document.createElement('div'); body.textContent = n.text || ''; body.style.color = '#cfe6ff'; body.style.fontSize = '0.9rem'; body.style.marginTop = '3px';

        main.appendChild(title); main.appendChild(body);
        li.appendChild(icon); li.appendChild(main);
        ul.appendChild(li);
    });
}

// Run a single task by ID (simulate time to complete)
function runTask(id) {
    const tasks = loadTasks();
    const t = tasks.find(x=>x.id===id); if (!t || t.status !== 'pending') return;
    t.status = 'in-progress'; saveTasks(tasks); renderTaskList();
    pushNotification({ title: 'Task started', text: `Started task: ${t.title}`, type: 'info', source: 'task' });
    // simulate duration
    setTimeout(()=>{
        t.status = 'done'; saveTasks(tasks); renderTaskList();
        pushNotification({ title: 'Task completed', text: `Completed task: ${t.title}`, type: 'success', source: 'task' });
        // update analytics/metrics when a task completes
        try {
            const s = getSimState(); if (s && s.analytics) { s.analytics.requestsHandled = (s.analytics.requestsHandled || 0) + 1; saveSimState(s); }
        } catch (e) {}
        // update live metrics immediately
        updateLiveMetricsTick();
    }, 3000 + Math.floor(Math.random()*3000));
}

// Auto-control runner: when enabled, pick next pending task every 4s
let autoControlInterval = null;
function startAutoControl() {
    if (autoControlInterval) return;
    autoControlInterval = setInterval(()=>{
        const tasks = loadTasks(); const next = tasks.find(t=>t.status==='pending'); if (next) runTask(next.id);
    }, 4000);
}
function stopAutoControl() { if (!autoControlInterval) return; clearInterval(autoControlInterval); autoControlInterval = null; }

// Wire auto-control checkbox
document.addEventListener('DOMContentLoaded', ()=>{
    const acb = document.getElementById('auto-control-checkbox');
    if (acb) {
        // ensure tasks exist
        loadTasks(); renderTaskList();
        if (currentUser === 'traffic') renderNotifications();
        acb.addEventListener('change', (e)=>{
            if (e.target.checked) { startAutoControl(); showToast('Auto Control enabled','info'); }
            else { stopAutoControl(); showToast('Auto Control disabled','info'); }
        });
    } else {
        // still render lists if checkbox not present
        // Only render lists if the current user is traffic (avoid showing on ambulance)
        if (currentUser === 'traffic') { renderTaskList(); renderNotifications(); } else { renderTaskList(); }
    }
});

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

    // Update notification area only for traffic user
    if (currentUser === 'traffic') {
        const notifList = document.getElementById('notifications-list');
        if (notifList) {
            notifList.innerHTML = '';
            const entries = [ `Simulation tick: ${new Date().toLocaleTimeString()}` ];
            entries.slice(0,10).forEach(e => {
                const li = document.createElement('li'); li.textContent = e; notifList.appendChild(li);
            });
        }
    }
    // Update analytics
    const analytics = document.getElementById('analytics-summary');
    if (analytics) analytics.textContent = `Requests handled: ${state.analytics.requestsHandled} — Avg response: ${state.analytics.avgResponseTime || 0} min`;

    // Update traffic-only live dashboard if visible
    try { updateTrafficLiveDashboard(state); } catch (e) { /* ignore */ }
}

// Traffic Live Dashboard: create the DOM panel and updater for traffic users
function setupTrafficLiveDashboard() {
    // Only create once
    if (document.getElementById('live-dashboard')) return;
    const container = document.getElementById('traffic-left') || document.getElementById('traffic-screen') || document.body;
    const panel = document.createElement('div'); panel.id = 'live-dashboard'; panel.className = 'white-card'; panel.style.marginTop = '12px'; panel.style.padding = '10px'; panel.style.background = 'linear-gradient(180deg, rgba(13,28,46,0.9), rgba(6,16,28,0.85))'; panel.style.color = '#e6eef8'; panel.style.border = '1px solid rgba(255,255,255,0.03)'; panel.innerHTML = `
        <h3 style="margin:0 0 8px 0">Live Dashboard</h3>
        <div id="live-requests" style="margin-bottom:8px">Requests: <em id="live-request-count">0</em></div>
        <div id="live-ambulances" style="margin-bottom:8px">Ambulances: <div id="live-ambulance-list" style="margin-top:6px"></div></div>
        <div id="live-ai" style="margin-top:6px">AI Insights: <div id="live-ai-list" style="margin-top:6px;color:#9fb7dd"></div></div>
    `;
    // insert near top of traffic screen if possible
    if (container && container.firstChild) container.insertBefore(panel, container.firstChild);
    else document.body.appendChild(panel);
}

function updateTrafficLiveDashboard(state) {
    if (currentUser !== 'traffic') return;
    const reqCountEl = document.getElementById('live-request-count');
    const ambListEl = document.getElementById('live-ambulance-list');
    const aiListEl = document.getElementById('live-ai-list');
    if (!reqCountEl && !ambListEl && !aiListEl) return;

    // Requests: check emergency request stored
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
        const count = saved && saved.status === 'pending' ? 1 : 0;
        if (reqCountEl) reqCountEl.textContent = count;
    } catch (e) { if (reqCountEl) reqCountEl.textContent = '0'; }

    // Ambulances: show id, ETA, position
    if (ambListEl && state && state.ambulances) {
        ambListEl.innerHTML = '';
        state.ambulances.forEach(a => {
            const div = document.createElement('div'); div.style.padding = '6px 0'; div.style.borderBottom = '1px dashed rgba(255,255,255,0.03)';
            const pos = interpolateRoute(a.route, a.idx);
            div.innerHTML = `<strong>${a.id}</strong> — ETA: ${predictETA(a)} min<br/><small style="color:#9fb7dd">Lat: ${pos[0].toFixed(4)}, Lng: ${pos[1].toFixed(4)}</small>`;
            ambListEl.appendChild(div);
        });
    }

    // AI Insights: reuse aiSuggestion area if present, otherwise show simple list
    if (aiListEl) {
        aiListEl.innerHTML = '';
        // Show a short summary: nearest intersection to first ambulance
        try {
            const s = state || getSimState();
            if (s && s.ambulances && s.ambulances.length) {
                const amb = s.ambulances[0]; const pos = interpolateRoute(amb.route, amb.idx);
                const list = loadIntersections();
                const near = list.map(i=>({ id:i.id, d: Math.hypot(i.lat-pos[0], i.lng-pos[1]) })).sort((a,b)=>a.d-b.d)[0];
                if (near) {
                    const p = document.createElement('div'); p.textContent = `Nearest intersection: ${near.id} — ${ (near.d*111000).toFixed(0) } m`; aiListEl.appendChild(p);
                }
                const load = document.createElement('div'); load.textContent = `Traffic density (sim): ${ (s.trafficDensity && s.trafficDensity.length) || 0 }`; load.style.color = '#9fb7dd'; aiListEl.appendChild(load);
            }
        } catch (e) { aiListEl.textContent = 'No AI data'; }
    }
}

// --- Live metrics (demo KPI cards) ---
const METRICS_KEY = 'demo_live_metrics';

function seedMetrics() {
    // initial demo values (match user's requested starting numbers)
    const m = {
        emergencies: 99,
        co2: 535, // kg
        trees: 27,
        lives: 13
    };
    localStorage.setItem(METRICS_KEY, JSON.stringify(m));
    return m;
}

function loadMetrics() { try { return JSON.parse(localStorage.getItem(METRICS_KEY)) || seedMetrics(); } catch (e) { return seedMetrics(); } }

function saveMetrics(m) { try { localStorage.setItem(METRICS_KEY, JSON.stringify(m)); } catch(e){} }

function updateLiveMetricsTick() {
    const elE = document.getElementById('metric-emergencies');
    const elCO2 = document.getElementById('metric-co2');
    const elTrees = document.getElementById('metric-trees');
    const elLives = document.getElementById('metric-lives');

    let m = loadMetrics();

    // Prefer to use simulation analytics for emergencies handled if available
    try {
        const s = getSimState();
        if (s && s.analytics && typeof s.analytics.requestsHandled === 'number') {
            m.emergencies = Math.max(m.emergencies, s.analytics.requestsHandled);
        }
    } catch (e) { /* ignore */ }

    // Simulate small increments: emergencies increase sometimes, co2/lives/trees scale with emergencies
    m.emergencies += Math.random() < 0.25 ? 1 : 0; // occasionally increment
    m.co2 = Math.round((m.co2 + Math.random() * 2) * 10) / 10; // small fractional growth
    // trees scaled roughly per 20 CO2 kg saved -> 1 tree
    m.trees = Math.max(0, Math.round(m.co2 / 20));
    // lives scale slowly with emergencies (approx 1 life per ~8 emergencies)
    m.lives = Math.max(1, Math.round(m.emergencies / 8));

    saveMetrics(m);

    if (elE) elE.textContent = m.emergencies;
    if (elCO2) elCO2.textContent = `${m.co2} kg`;
    if (elTrees) elTrees.textContent = m.trees;
    if (elLives) elLives.textContent = m.lives;
}

// Start live metrics ticking every 1 second
setInterval(updateLiveMetricsTick, 1000);
// Run once at load
document.addEventListener('DOMContentLoaded', () => { updateLiveMetricsTick(); });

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
    // Ambulance 'activate-green-corridor' button removed; traffic button is wired elsewhere
    // Start sim automatically
    try { startSimulation(); } catch (e) { console.warn(e); }
    renderSim(getSimState());
    
    // Wire auto-approve checkbox for Traffic Console
    try {
        const autoCb = document.getElementById('auto-approve-checkbox');
        if (autoCb) {
            autoCb.checked = loadTrafficAutoApprove();
            autoCb.addEventListener('change', (e) => { saveTrafficAutoApprove(!!e.target.checked); showToast(`Auto-approve ${e.target.checked ? 'enabled' : 'disabled'}`, 'info'); });
        }
    } catch (e) { console.warn('auto-approve wiring failed', e); }

    // Periodic watcher for auto-approve: check every 2s
    setInterval(() => {
        try {
            if (!loadTrafficAutoApprove()) return;
            // If there is a pending request, auto-clear it
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
            if (saved && saved.status === 'pending') {
                autoClearPendingRequest('auto-approve cron');
            }
        } catch (e) { /* ignore */ }
    }, 2000);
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
                if (near) {
                    aiSuggestion.textContent = `AI recommends: Set ${near.id} GREEN — ambulance nearby`;
                    // Notify traffic operators (rate-limited per intersection)
                    if (_shouldNotify(`proximity_${near.id}`, 20000)) {
                        pushNotification({ title: 'Ambulance nearby', text: `Ambulance approaching ${near.id}. Recommend setting GREEN.`, type: 'warn', source: 'ai' });
                    }
                }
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
    // Make accessible: keyboard focusable and announceable as a button
    aiEl.setAttribute('tabindex', '0');
    aiEl.setAttribute('role', 'button');
    aiEl.setAttribute('aria-controls', 'ai-panel');
    aiEl.setAttribute('aria-expanded', AI_ASSIST ? 'true' : 'false');

    function openAIPanel() {
        const panel = document.getElementById('ai-panel');
        if (!panel) return;
        // Ensure panel is visible
        panel.classList.remove('hidden');
        // Focus first focusable element inside panel, or the panel itself
        const focusable = panel.querySelector('button, [tabindex]:not([tabindex="-1"]), a, input, select, textarea');
        if (focusable) focusable.focus();
        else {
            panel.setAttribute('tabindex', '-1');
            panel.focus();
        }
        // brief visual highlight to draw attention
        const prev = panel.style.boxShadow;
        panel.style.transition = 'box-shadow 0.25s';
        panel.style.boxShadow = '0 0 0 4px rgba(30,150,255,0.12)';
        setTimeout(() => { panel.style.boxShadow = prev || ''; }, 700);
    }

    function toggleAIAssistAndOpenPanel() {
        // toggle AI assist state
        setAIAssist(!AI_ASSIST);
        // update label
        aiEl.textContent = AI_ASSIST ? '🟢 Active' : '🔴 Manual';
        aiEl.setAttribute('aria-expanded', AI_ASSIST ? 'true' : 'false');
        // Open/bring-into-view the AI panel for operators
        openAIPanel();
    }

    aiEl.addEventListener('click', toggleAIAssistAndOpenPanel);
    aiEl.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            toggleAIAssistAndOpenPanel();
        }
    });
});
