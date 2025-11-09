from fastapi import FastAPI, Request, Form
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
import httpx
from geopy.geocoders import Nominatim
from typing import Dict, List, Tuple
import asyncio
from pathlib import Path

app = FastAPI(title="RouteDiscover API", version="1.0.0")

# Create directories if they don't exist
Path("static").mkdir(exist_ok=True)
Path("templates").mkdir(exist_ok=True)

app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates")

# Configuration
OSRM_URL = "http://router.project-osrm.org/route/v1/driving"
OVERPASS_URL = "https://overpass-api.de/api/interpreter"
TIMEOUT = 30.0

geolocator = Nominatim(user_agent="routediscover-v1.0")

@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    """Serve the main application page"""
    return templates.TemplateResponse("index.html", {"request": request})

@app.post("/api/route-and-amenities")
async def route_and_amenities(
    request: Request,
    origin: str = Form(...),
    destination: str = Form(...),
    radius: int = Form(500)
):
    """
    Calculate route and find amenities along the way
    
    Args:
        origin: Starting location (address or place name)
        destination: Ending location (address or place name)
        radius: Search radius in meters for amenities (default: 500)
    
    Returns:
        JSON with route geometry and categorized amenities
    """
    
    print(f"Received request - Origin: {origin}, Destination: {destination}, Radius: {radius}")
    
    try:
        # Validate radius
        if radius < 100 or radius > 5000:
            return JSONResponse(
                status_code=400,
                content={"error": "Radius must be between 100 and 5000 meters"}
            )
        
        # Geocode origin and destination
        try:
            o_loc = geolocator.geocode(origin, timeout=10)
            d_loc = geolocator.geocode(destination, timeout=10)
        except Exception as e:
            return JSONResponse(
                status_code=500,
                content={"error": f"Geocoding failed: {str(e)}"}
            )
        
        if not o_loc or not d_loc:
            return JSONResponse(
                status_code=404,
                content={"error": "Could not find one or both locations. Please check your addresses."}
            )
        
        o_lat, o_lon = o_loc.latitude, o_loc.longitude
        d_lat, d_lon = d_loc.latitude, d_loc.longitude

        # Get route from OSRM
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            try:
                osrm_resp = await client.get(
                    f"{OSRM_URL}/{o_lon},{o_lat};{d_lon},{d_lat}",
                    params={"overview": "full", "geometries": "geojson"}
                )
                
                if osrm_resp.status_code != 200:
                    return JSONResponse(
                        status_code=500,
                        content={"error": "Could not calculate route. Please try again."}
                    )
                
                route_data = osrm_resp.json()
                
                if not route_data.get('routes'):
                    return JSONResponse(
                        status_code=404,
                        content={"error": "No route found between these locations."}
                    )
                
                geometry = route_data['routes'][0]['geometry']
                coords = geometry['coordinates']
                distance = route_data['routes'][0]['distance']  # in meters
                duration = route_data['routes'][0]['duration']  # in seconds

                # Sample points along route for amenity search
                sample_points = calculate_sample_points(coords, distance)
                
                # Query Overpass for amenities near sample points
                amenities = await fetch_amenities_along_route(
                    client, sample_points, radius
                )

            except httpx.TimeoutException:
                return JSONResponse(
                    status_code=504,
                    content={"error": "Request timed out. Please try again."}
                )
            except Exception as e:
                return JSONResponse(
                    status_code=500,
                    content={"error": f"Error fetching route data: {str(e)}"}
                )

        return {
            'origin': {
                'lat': o_lat,
                'lon': o_lon,
                'address': o_loc.address
            },
            'destination': {
                'lat': d_lat,
                'lon': d_lon,
                'address': d_loc.address
            },
            'route_info': {
                'distance_km': round(distance / 1000, 2),
                'duration_min': round(duration / 60, 1)
            },
            'route_geojson': {
                'type': 'Feature',
                'geometry': {
                    'type': 'LineString',
                    'coordinates': coords
                }
            },
            'amenities': amenities
        }
    
    except Exception as e:
        return JSONResponse(
            status_code=500,
            content={"error": f"Unexpected error: {str(e)}"}
        )


def calculate_sample_points(coords: List[List[float]], distance: float) -> List[Tuple[float, float]]:
    """
    Calculate evenly distributed sample points along the route
    
    Args:
        coords: List of [lon, lat] coordinates
        distance: Total route distance in meters
    
    Returns:
        List of (lat, lon) tuples for sampling
    """
    total_points = len(coords)
    
    if total_points <= 10:
        sample_points = coords
    else:
        # Calculate number of sample points based on distance
        # 1 point per 5km, minimum 5, maximum 15
        num_samples = min(15, max(5, int(distance / 5000)))
        step = max(1, total_points // num_samples)
        sample_points = [coords[i * step] for i in range(num_samples)]
        
        # Always include the last point
        if sample_points[-1] != coords[-1]:
            sample_points.append(coords[-1])
    
    # Convert to (lat, lon) tuples
    return [(c[1], c[0]) for c in sample_points]


async def fetch_amenities_along_route(
    client: httpx.AsyncClient,
    sample_points: List[Tuple[float, float]],
    radius: int
) -> Dict[str, List[Dict]]:
    """
    Fetch amenities from OpenStreetMap along route sample points
    
    Args:
        client: HTTP client
        sample_points: List of (lat, lon) coordinate tuples
        radius: Search radius in meters
    
    Returns:
        Dictionary of amenities categorized by type
    """
    amenities = {}
    seen = set()
    
    # Define amenity types to search for
    amenity_types = [
        'restaurant', 'cafe', 'fuel', 'atm', 
        'bank', 'pharmacy', 'hospital', 'fast_food',
        'charging_station', 'parking'
    ]
    
    amenity_filter = '|'.join(amenity_types)
    
    # Create tasks for parallel querying
    tasks = []
    for lat, lon in sample_points:
        query = f"""
        [out:json][timeout:25];
        (
          node["amenity"~"{amenity_filter}"](around:{radius},{lat},{lon});
          way["amenity"~"{amenity_filter}"](around:{radius},{lat},{lon});
        );
        out center;
        """
        tasks.append(query_overpass(client, query))
    
    # Execute queries in parallel
    results = await asyncio.gather(*tasks, return_exceptions=True)
    
    # Process results
    for result in results:
        if isinstance(result, Exception):
            continue
        
        for el in result.get('elements', []):
            key = (el.get('type'), el.get('id'))
            if key in seen:
                continue
            seen.add(key)
            
            tags = el.get('tags') or {}
            amen = tags.get('amenity')
            
            if not amen:
                continue
            
            name = tags.get('name', 'Unnamed')
            
            # Get coordinates
            if el.get('type') == 'node':
                plat = el.get('lat')
                plon = el.get('lon')
            else:
                center = el.get('center') or {}
                plat = center.get('lat')
                plon = center.get('lon')
            
            if not plat or not plon:
                continue
            
            entry = {
                'id': el.get('id'),
                'type': amen,
                'name': name,
                'lat': plat,
                'lon': plon,
                'tags': tags
            }
            
            amenities.setdefault(amen, []).append(entry)
    
    return amenities


async def query_overpass(client: httpx.AsyncClient, query: str) -> Dict:
    """
    Query Overpass API with error handling
    
    Args:
        client: HTTP client
        query: Overpass QL query
    
    Returns:
        JSON response or empty dict on error
    """
    try:
        resp = await client.post(OVERPASS_URL, data=query, timeout=25.0)
        if resp.status_code == 200:
            return resp.json()
    except Exception:
        pass
    return {}


@app.get("/health")
async def health_check():
    """Health check endpoint"""
    return {"status": "healthy", "service": "RouteDiscover API"}


@app.get("/api/test")
async def test_endpoint():
    """Test endpoint to verify API is working"""
    return {"status": "ok", "message": "API is working"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        app, 
        host="0.0.0.0", 
        port=8001,
        log_level="info"
    )