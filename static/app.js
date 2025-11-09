// Initialize map
const map = L.map('map').setView([20.5937, 78.9629], 5);

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '© OpenStreetMap contributors',
  maxZoom: 19
}).addTo(map);

let routeLayer = null;
let markersLayer = L.layerGroup().addTo(map);

// Autocomplete functionality
let debounceTimer;
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

function setupAutocomplete(inputId) {
    const input = document.getElementById(inputId);
    const listId = inputId + 'List';
    
    let datalist = document.getElementById(listId);
    if (!datalist) {
        datalist = document.createElement('div');
        datalist.id = listId;
        datalist.className = 'autocomplete-list';
        datalist.style.cssText = 'position:absolute;background:white;border:1px solid #d1dbe6;max-height:250px;overflow-y:auto;z-index:10000;display:none;box-shadow:0 4px 12px rgba(0,0,0,0.15);border-radius:8px;margin-top:4px;';
        input.parentNode.style.position = 'relative';
        input.parentNode.appendChild(datalist);
    }
    
    input.addEventListener('input', async function() {
        clearTimeout(debounceTimer);
        const query = this.value.trim();
        
        if (query.length < 3) {
            datalist.style.display = 'none';
            return;
        }
        
        debounceTimer = setTimeout(async () => {
            try {
                const response = await fetch(`${NOMINATIM_URL}?q=${encodeURIComponent(query)}&format=json&limit=5&addressdetails=1`);
                const results = await response.json();
                
                if (results.length > 0) {
                    datalist.innerHTML = results.map(r => 
                        `<div class="autocomplete-item" style="padding:12px 16px;cursor:pointer;border-bottom:1px solid #f0f0f0;transition:all 0.2s;" data-display="${r.display_name}">${r.display_name}</div>`
                    ).join('');
                    datalist.style.display = 'block';
                    datalist.style.width = input.offsetWidth + 'px';
                    
                    datalist.querySelectorAll('.autocomplete-item').forEach(item => {
                        item.addEventListener('click', function() {
                            input.value = this.dataset.display;
                            datalist.style.display = 'none';
                        });
                        item.addEventListener('mouseenter', function() {
                            this.style.backgroundColor = '#f8fafc';
                        });
                        item.addEventListener('mouseleave', function() {
                            this.style.backgroundColor = 'white';
                        });
                    });
                } else {
                    datalist.style.display = 'none';
                }
            } catch (error) {
                console.error('Autocomplete error:', error);
            }
        }, 300);
    });
    
    document.addEventListener('click', function(e) {
        if (e.target !== input) {
            datalist.style.display = 'none';
        }
    });
}

// Initialize autocomplete for both inputs
setupAutocomplete('origin');
setupAutocomplete('destination');

// Amenity icons mapping
const amenityIcons = {
  restaurant: 'ti-tools-kitchen-2',
  cafe: 'ti-coffee',
  fuel: 'ti-gas-station',
  atm: 'ti-cash',
  bank: 'ti-building-bank',
  pharmacy: 'ti-pill',
  hospital: 'ti-emergency-bed',
  fast_food: 'ti-pizza',
  charging_station: 'ti-charging-pile',
  parking: 'ti-parking'
};

// Amenity colors for markers
const amenityColors = {
  restaurant: '#f093fb',
  cafe: '#fcb69f',
  fuel: '#ff6a88',
  atm: '#4facfe',
  bank: '#43e97b',
  pharmacy: '#fa709a',
  hospital: '#30cfd0'
};

// Form submission
document.getElementById('routeForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const btn = e.target.querySelector('button[type="submit"]');
  const btnText = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Searching...';
  
  const formData = new FormData(e.target);
  
  try {
    const response = await fetch('/api/route-and-amenities', {
      method: 'POST',
      body: formData
    });
    
    const data = await response.json();
    
    if (data.error) {
      showNotification('Error: ' + data.error, 'danger');
      return;
    }
    
    displayRoute(data);
    displayAmenities(data.amenities);
    
    showNotification('Route and amenities loaded successfully!', 'success');
    
  } catch (error) {
    showNotification('Failed to fetch route: ' + error.message, 'danger');
  } finally {
    btn.disabled = false;
    btn.innerHTML = btnText;
  }
});

function displayRoute(data) {
  // Clear previous layers
  if (routeLayer) {
    map.removeLayer(routeLayer);
  }
  markersLayer.clearLayers();
  
  // Add route
  const coords = data.route_geojson.geometry.coordinates.map(c => [c[1], c[0]]);
  routeLayer = L.polyline(coords, {
    color: '#667eea',
    weight: 5,
    opacity: 0.8,
    lineJoin: 'round',
    lineCap: 'round'
  }).addTo(map);
  
  // Add origin marker
  const originIcon = L.divIcon({
    html: `<div style="background: linear-gradient(135deg, #43e97b 0%, #38f9d7 100%); width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: white; font-weight: bold; box-shadow: 0 4px 12px rgba(67, 233, 123, 0.4); border: 3px solid white;"><i class="ti ti-map-pin" style="font-size: 18px;"></i></div>`,
    className: '',
    iconSize: [32, 32],
    iconAnchor: [16, 32]
  });
  
  L.marker([data.origin.lat, data.origin.lon], { icon: originIcon })
    .addTo(markersLayer)
    .bindPopup('<strong>Origin</strong>');
  
  // Add destination marker
  const destIcon = L.divIcon({
    html: `<div style="background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%); width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: white; font-weight: bold; box-shadow: 0 4px 12px rgba(240, 147, 251, 0.4); border: 3px solid white;"><i class="ti ti-flag" style="font-size: 18px;"></i></div>`,
    className: '',
    iconSize: [32, 32],
    iconAnchor: [16, 32]
  });
  
  L.marker([data.destination.lat, data.destination.lon], { icon: destIcon })
    .addTo(markersLayer)
    .bindPopup('<strong>Destination</strong>');
  
  // Fit bounds
  map.fitBounds(routeLayer.getBounds(), { padding: [50, 50] });
}

function displayAmenities(amenities) {
  const container = document.getElementById('amenitiesList');
  const count = document.getElementById('amenityCount');
  
  container.innerHTML = '';
  let total = 0;
  
  // Sort amenity types
  const sortedTypes = Object.keys(amenities).sort();
  
  sortedTypes.forEach((type, typeIndex) => {
    const items = amenities[type];
    total += items.length;
    
    // Add category header
    const categoryHeader = document.createElement('div');
    categoryHeader.className = 'mb-3';
    categoryHeader.innerHTML = `
      <div class="d-flex align-items-center mb-2 pb-2" style="border-bottom: 2px solid #e9ecef;">
        <div class="amenity-icon-badge category-${type} me-2">
          <i class="ti ${amenityIcons[type] || 'ti-map-pin'}"></i>
        </div>
        <h4 class="mb-0 text-capitalize" style="font-weight: 600; font-size: 1rem; color: #1e293b;">
          ${type.replace('_', ' ')} <span class="badge bg-secondary ms-2" style="font-size: 0.7rem;">${items.length}</span>
        </h4>
      </div>
    `;
    container.appendChild(categoryHeader);
    
    // Add items as cards
    items.forEach((item, index) => {
      const name = item.name || 'Unnamed ' + type;
      const street = item.tags?.['addr:street'] || '';
      const housenumber = item.tags?.['addr:housenumber'] || '';
      const city = item.tags?.['addr:city'] || '';
      const postcode = item.tags?.['addr:postcode'] || '';
      const phone = item.tags?.['phone'] || item.tags?.['contact:phone'] || '';
      
      // Build full address
      let fullAddress = '';
      if (housenumber && street) {
        fullAddress = `${housenumber} ${street}`;
      } else if (street) {
        fullAddress = street;
      }
      if (city) {
        fullAddress += fullAddress ? `, ${city}` : city;
      }
      if (postcode) {
        fullAddress += fullAddress ? ` ${postcode}` : postcode;
      }
      
      const card = document.createElement('div');
      card.className = 'card mb-2';
      card.style.cssText = 'border-left: 3px solid ' + (amenityColors[type] || '#667eea') + '; cursor: pointer; transition: all 0.2s;';
      card.style.animationDelay = `${(typeIndex * items.length + index) * 0.03}s`;
      
      card.innerHTML = `
        <div class="card-body p-2">
          <div class="d-flex align-items-start">
            <div class="amenity-icon-badge category-${type} me-2" style="width: 36px; height: 36px; font-size: 1.1rem;">
              <i class="ti ${amenityIcons[type] || 'ti-map-pin'}"></i>
            </div>
            <div class="flex-grow-1" style="min-width: 0;">
              <h5 class="mb-1" style="font-weight: 600; font-size: 0.875rem; color: #1e293b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                ${name}
              </h5>
              ${fullAddress ? `
                <div class="mb-1" style="font-size: 0.75rem; color: #64748b;">
                  <i class="ti ti-map-pin" style="font-size: 0.75rem;"></i> ${fullAddress}
                </div>
              ` : ''}
              ${phone ? `
                <div class="mb-1" style="font-size: 0.75rem; color: #64748b;">
                  <i class="ti ti-phone" style="font-size: 0.75rem;"></i> ${phone}
                </div>
              ` : ''}
              <div style="font-size: 0.7rem; color: #94a3b8;">
                <i class="ti ti-current-location" style="font-size: 0.7rem;"></i> 
                ${item.lat.toFixed(5)}, ${item.lon.toFixed(5)}
              </div>
            </div>
            <button class="btn btn-sm btn-icon" onclick="zoomToAmenity(${item.lat}, ${item.lon}); event.stopPropagation();" style="flex-shrink: 0;">
              <i class="ti ti-focus"></i>
            </button>
          </div>
        </div>
      `;
      
      // Add hover effect
      card.addEventListener('mouseenter', function() {
        this.style.transform = 'translateX(4px)';
        this.style.boxShadow = '0 4px 12px rgba(0,0,0,0.1)';
      });
      card.addEventListener('mouseleave', function() {
        this.style.transform = 'translateX(0)';
        this.style.boxShadow = '';
      });
      
      // Click to zoom
      card.addEventListener('click', function() {
        zoomToAmenity(item.lat, item.lon);
      });
      
      container.appendChild(card);
      
      // Add marker to map
      const markerIcon = L.divIcon({
        html: `<div style="background: ${amenityColors[type] || '#667eea'}; width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: white; box-shadow: 0 2px 8px rgba(0,0,0,0.25); border: 2px solid white;"><i class="ti ${amenityIcons[type] || 'ti-map-pin'}" style="font-size: 16px;"></i></div>`,
        className: '',
        iconSize: [30, 30],
        iconAnchor: [15, 15]
      });
      
      L.marker([item.lat, item.lon], { icon: markerIcon })
        .addTo(markersLayer)
        .bindPopup(`
          <div style="min-width: 220px; max-width: 280px;">
            <h6 style="margin-bottom: 8px; font-weight: 600; color: #1e293b; font-size: 0.95rem;">${name}</h6>
            <div style="margin-bottom: 6px;">
              <span class="badge" style="background: ${amenityColors[type] || '#667eea'}; font-size: 0.7rem;">${type.replace('_', ' ')}</span>
            </div>
            ${fullAddress ? `<p style="margin-bottom: 4px; font-size: 0.8rem; color: #64748b;"><i class="ti ti-map-pin"></i> ${fullAddress}</p>` : ''}
            ${phone ? `<p style="margin-bottom: 4px; font-size: 0.8rem; color: #64748b;"><i class="ti ti-phone"></i> ${phone}</p>` : ''}
            <p style="margin-bottom: 0; font-size: 0.75rem; color: #94a3b8;">
              <i class="ti ti-current-location"></i> ${item.lat.toFixed(5)}, ${item.lon.toFixed(5)}
            </p>
          </div>
        `);
    });
  });
  
  count.textContent = `${total} found`;
  
  if (total === 0) {
    container.innerHTML = `
      <div class="empty">
        <div class="empty-icon">
          <i class="ti ti-mood-sad"></i>
        </div>
        <p class="empty-title">No amenities found</p>
        <p class="empty-subtitle text-muted">Try adjusting your search radius or route</p>
      </div>
    `;
  }
}

function zoomToAmenity(lat, lon) {
  map.setView([lat, lon], 16, {
    animate: true,
    duration: 1
  });
  
  // Flash the marker
  markersLayer.eachLayer((layer) => {
    if (layer instanceof L.Marker) {
      const latlng = layer.getLatLng();
      if (Math.abs(latlng.lat - lat) < 0.0001 && Math.abs(latlng.lng - lon) < 0.0001) {
        layer.openPopup();
      }
    }
  });
}

function showNotification(message, type = 'info') {
  // Create notification element
  const notification = document.createElement('div');
  notification.className = `alert alert-${type} alert-dismissible fade show`;
  notification.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    z-index: 10000;
    min-width: 300px;
    box-shadow: var(--shadow-xl);
    border-radius: 12px;
    animation: slideInRight 0.3s ease-out;
  `;
  
  notification.innerHTML = `
    ${message}
    <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
  `;
  
  document.body.appendChild(notification);
  
  // Auto remove after 5 seconds
  setTimeout(() => {
    notification.classList.remove('show');
    setTimeout(() => notification.remove(), 300);
  }, 5000);
}

// Add slide in animation
const style = document.createElement('style');
style.textContent = `
  @keyframes slideInRight {
    from {
      opacity: 0;
      transform: translateX(100px);
    }
    to {
      opacity: 1;
      transform: translateX(0);
    }
  }
`;
document.head.appendChild(style);