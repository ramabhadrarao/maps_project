# From→To Amenities

A mini web app that finds routes between two locations and displays nearby amenities along the way.

## Features

- Input origin and destination addresses
- Geocode addresses using Nominatim
- Get route from OSRM public API
- Find amenities (restaurants, cafes, gas stations, ATMs, etc.) along the route using Overpass API
- Interactive map with Leaflet
- Responsive UI with Tabler CSS

## Setup

1. Create a virtual environment:
```bash
python -m venv venv
```

2. Activate the virtual environment:
   - Windows (CMD): `venv\Scripts\activate.bat`
   - Windows (PowerShell): `venv\Scripts\Activate.ps1`
   - Linux/Mac: `source venv/bin/activate`

3. Install dependencies:
```bash
pip install -r requirements.txt
```

4. Run the server:
```bash
python app.py
```

5. Open your browser to `http://localhost:8000`

## Usage

1. Enter an origin address (e.g., "New York, NY")
2. Enter a destination address (e.g., "Boston, MA")
3. Optionally adjust the search radius (default 300m)
4. Click "Find route & amenities"
5. View the route on the map with amenity markers

## Tech Stack

- Backend: FastAPI (Python)
- Frontend: Tabler UI (CDN) + Leaflet (CDN)
- APIs: Nominatim (geocoding), OSRM (routing), Overpass (POIs)
