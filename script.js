// ------- 1. Map setup -------

const map = L.map('map').setView([20, 0], 2);

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 8,
}).addTo(map);

// Store markers / tracks by balloon ID
const balloonTracks = new Map();
const balloonMarkers = new Map();
let currentPolyline = null;

// ------- 2. Fetch balloon data for last 24h -------

async function fetchBalloonHistory() {
  const snapshots = [];

  for (let i = 0; i < 24; i++) {
    const num = String(i).padStart(2, '0');
    const url = `https://a.windbornesystems.com/treasure/${num}.json`;

    try {
      const res = await fetch(url);

      // some endpoints may be 4xx/5xx
      if (!res.ok) {
        console.warn(`Skipping hour ${num}, HTTP status ${res.status}`);
        continue;
      }

      const data = await res.json();
      console.log(`Hour ${num} sample:`, data); // <-- inspect shape in devtools
      snapshots.push({ hour: i, data });
    } catch (err) {
      console.warn(`Error parsing hour ${num}, skipping`, err);
    }
  }

  return snapshots;
}

// ------- 3. Group by balloon & normalize coords -------

function buildTracks(snapshots) {
  // NOTE: You MUST adjust these key names after inspecting console.log above.
  // I am guessing they look like:
  // { id: "some-identifier", lat: 12.34, lon: 56.78, ... }

  snapshots.forEach(({ hour, data }) => {
    if (!Array.isArray(data)) return;

    data.forEach(point => {
      const id = point.id || point.name || point.identifier; // adjust based on actual data
      const lat = point.lat || point.latitude;
      const lon = point.lon || point.longitude;

      if (!id || typeof lat !== 'number' || typeof lon !== 'number') return;

      if (!balloonTracks.has(id)) {
        balloonTracks.set(id, []);
      }

      balloonTracks.get(id).push({
        hour,
        lat,
        lon,
        raw: point
      });
    });
  });

  // sort each track by hour ascending
  for (const [id, track] of balloonTracks.entries()) {
    track.sort((a, b) => a.hour - b.hour);
  }
}

// ------- 4. Populate dropdown -------

function populateDropdown() {
  const select = document.getElementById('balloon-select');
  select.innerHTML = '<option value="">Select a balloon</option>';

  Array.from(balloonTracks.keys()).forEach(id => {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = id;
    select.appendChild(option);
  });

  select.addEventListener('change', () => {
    const id = select.value;
    if (!id) return;
    focusBalloon(id);
  });
}

// ------- 5. Plot balloons on map -------

function plotAllBalloonEndPoints() {
  // clear existing markers and tracks
  balloonMarkers.forEach(marker => marker.remove());
  balloonMarkers.clear();

  balloonTracks.forEach((track, id) => {
    const last = track[track.length - 1];
    const marker = L.marker([last.lat, last.lon])
      .addTo(map)
      .bindPopup(`<b>${id}</b><br>Lat: ${last.lat.toFixed(2)}, Lon: ${last.lon.toFixed(2)}`);

    balloonMarkers.set(id, marker);
  });
}

// ------- 6. Focus on one balloon -------

async function focusBalloon(id) {
  const track = balloonTracks.get(id);
  if (!track || track.length === 0) return;

  // Remove previous polyline
  if (currentPolyline) {
    currentPolyline.remove();
  }

  const coords = track.map(p => [p.lat, p.lon]);
  currentPolyline = L.polyline(coords, { weight: 3 }).addTo(map);

  // Zoom to track bounds
  map.fitBounds(currentPolyline.getBounds(), { padding: [20, 20] });

  const last = track[track.length - 1];
  updateBalloonInfo(id, track, last);

  // Fetch weather for last point
  const weather = await getWeather(last.lat, last.lon);
  updateWeatherInfo(weather);
}

// ------- 7. Open-Meteo weather -------

async function getWeather(lat, lon) {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.statusText);
    const json = await res.json();
    return json.current_weather;
  } catch (err) {
    console.warn('Weather fetch failed', err);
    return null;
  }
}

// ------- 8. Update UI -------

function updateBalloonInfo(id, track, last) {
  document.getElementById('balloon-id').textContent = id;
  document.getElementById('balloon-pos').textContent =
    `${last.lat.toFixed(2)}, ${last.lon.toFixed(2)}`;

  const ageHours = track[track.length - 1].hour - track[0].hour;
  document.getElementById('balloon-age').textContent =
    `${ageHours} hour window (${track.length} points)`;
}

function updateWeatherInfo(weather) {
  if (!weather) {
    document.getElementById('weather-temp').textContent = 'N/A';
    document.getElementById('weather-wind').textContent = 'N/A';
    document.getElementById('weather-code').textContent = 'N/A';
    return;
  }

  document.getElementById('weather-temp').textContent = `${weather.temperature} °C`;
  document.getElementById('weather-wind').textContent = `${weather.windspeed} m/s`;
  document.getElementById('weather-code').textContent = weather.weathercode;
}

// ------- 9. Bootstrap -------

async function main() {
  const snapshots = await fetchBalloonHistory();
  buildTracks(snapshots);
  populateDropdown();
  plotAllBalloonEndPoints();
}

main();

