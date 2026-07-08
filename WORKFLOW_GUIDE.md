# SUKOL System Workflow Guide

## Complete Workflow: From Images to Orthomosaic

This guide explains the complete end-to-end workflow for generating orthomosaics from UAV images.

---

## Prerequisites

### Required Image Format
- **File Types**: JPG, PNG, TIFF
- **EXIF GPS Data**: REQUIRED
  - Latitude
  - Longitude
  - Altitude (optional but recommended)
- **Image Quality**: High resolution recommended for better results

### Software Requirements
- **Frontend**: Running on port 5173 (Vite dev server)
- **Backend**: Running on port 3001 (Express server)
- **Database**: Supabase (PostgreSQL with PostGIS)
- **Processing**: OpenDroneMap (ODM) - Docker container recommended

---

## Step-by-Step Workflow

### 1. Create a Project

**Action**: Navigate to the Projects page and click "New Project"

**Required Information**:
- Project Name (required)
- Description (optional)
- Latitude/Longitude (optional - can be extracted from images)

**What Happens**:
- A new project record is created in the database
- The project is assigned a unique ID
- You're redirected to the project detail page

---

### 2. Create a Flight

**Action**: On the project detail page, click "New Flight"

**Required Information**:
- Flight Date (defaults to today)
- Altitude (in meters)
- Overlap Percentage (recommended: 70%)
- Notes (optional)

**What Happens**:
- A flight record is created and linked to your project
- The flight serves as a container for organizing images from the same survey mission

---

### 3. Upload Images

**Action**: Click "Upload Images" on a flight

**Process**:
1. Select or drag-and-drop multiple image files
2. System automatically validates each image:
   - Checks if file is a valid image
   - Extracts EXIF GPS metadata
   - Displays GPS coordinates if found
   - Shows warning if GPS data is missing
3. Only images with GPS data will be uploaded
4. Each image is stored with its GPS coordinates

**What Happens**:
- Images are uploaded to Supabase Storage (bucket: `uav-images`)
- Image metadata is saved to the database:
  - File path
  - GPS coordinates (latitude, longitude, altitude)
  - Capture timestamp
- Image thumbnails are displayed on the project page

**Important Notes**:
- Images WITHOUT GPS data will be skipped
- You can upload multiple batches of images
- Minimum recommended: 5-10 images with good overlap

---

### 4. Generate Orthomosaic

**Action**: Click "Generate Orthomosaic" button

**Requirements**:
- At least one image uploaded
- Images must have GPS coordinates

**Process**:
1. Backend creates a processing job
2. Job is added to the processing queue
3. When ready, the job starts processing:
   - Status changes to "Processing"
   - Progress bar shows completion percentage
   - Updates every 3 seconds
4. Processing steps:
   - Downloads all images from the project
   - Sends to OpenDroneMap (ODM)
   - ODM performs photogrammetry processing
   - Generates orthomosaic image
   - Saves result to database

**Status Indicators**:
- **Pending**: Job is queued, waiting to start
- **Processing**: ODM is actively processing (shows progress %)
- **Completed**: Orthomosaic is ready
- **Failed**: An error occurred (displays error message)

**What Happens**:
- Processing job record created in database
- Job queue manages concurrent processing
- ODM receives images and processing options
- System polls ODM for status updates
- Final orthomosaic is saved and linked to project

---

### 5. Download Results

**Action**: Once status is "Completed", click "Download Orthomosaic"

**What You Get**:
- High-resolution orthomosaic image
- Georeferenced (includes coordinate information)
- Can be imported into GIS software

---

## API Endpoints

### Frontend to Backend Communication

**Start Processing**:
```
POST /api/processing/process/{projectId}
Headers:
  Authorization: Bearer {supabase_token}
Body: {}
```

**Get Processing Status**:
```
GET /api/processing/status/{jobId}
Headers:
  Authorization: Bearer {supabase_token}
```

**Get Orthomosaic**:
```
GET /api/processing/orthomosaic/{projectId}
Headers:
  Authorization: Bearer {supabase_token}
```

---

## Backend Processing Engine

### OpenDroneMap Integration

The backend communicates with ODM via its API:

```javascript
// Configuration (in .env)
ODM_API_URL=http://localhost:3000
ODM_API_TOKEN=your_odm_token
```

### Processing Flow

1. **Job Creation**: Backend creates a job and adds to queue
2. **Image Preparation**: Fetches all images for the project from database
3. **ODM Submission**: Sends images to ODM with project name
4. **Status Polling**: Checks ODM every 10 seconds for progress
5. **Download Results**: Once complete, downloads orthomosaic from ODM
6. **Save to Database**: Stores orthomosaic path and metadata

### Fallback Mode

If ODM is not configured, the system runs in "generic processing" mode:
- Simulates processing with progress updates
- Completes successfully but doesn't generate actual orthomosaic
- Useful for testing the workflow without ODM

---

## Database Schema

### Key Tables

**projects**:
- Stores project information
- Links to user account

**flights**:
- Stores flight/mission information
- Links to a project

**images**:
- Stores individual images and GPS coordinates
- Links to a flight

**processing_jobs**:
- Tracks orthomosaic generation jobs
- Stores status and progress

**orthomosaics**:
- Stores final orthomosaic outputs
- Links to project and processing job

---

## Troubleshooting

### Images Won't Upload
- **Check**: Do images have EXIF GPS data?
- **Solution**: Use a GPS-enabled camera or add GPS data using EXIF tools

### Processing Fails Immediately
- **Check**: Are there any images uploaded?
- **Solution**: Upload at least 5-10 images with good overlap

### Processing Stuck at 0%
- **Check**: Is the backend server running?
- **Check**: Is ODM running and accessible?
- **Solution**: Check backend logs for error messages

### No GPS Data Extracted
- **Check**: Image file format (JPG works best)
- **Check**: EXIF data exists using image viewer
- **Solution**: Re-export images with GPS metadata

---

## Best Practices

### Image Capture
1. Use 70-80% overlap between images
2. Maintain consistent altitude
3. Ensure good lighting conditions
4. Avoid motion blur
5. Capture on clear days for best results

### Project Organization
1. Create separate projects for different survey areas
2. Create separate flights for different survey dates
3. Use descriptive names and notes
4. Document flight conditions

### Processing
1. Upload all images before processing
2. Don't modify project while processing
3. Wait for completion before starting new job
4. Download results immediately after completion

---

## Environment Variables

### Frontend (.env)
```
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
VITE_BACKEND_URL=http://localhost:3001
```

### Backend (backend/.env)
```
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
ODM_API_URL=http://localhost:3000
ODM_API_TOKEN=your_odm_token
PORT=3001
MAX_CONCURRENT_JOBS=2
PHOTOGRAMMETRY_ENGINE=odm
```

---

## Next Steps

After successfully generating an orthomosaic:
1. Download the orthomosaic image
2. Import into QGIS or other GIS software
3. Perform measurements and analysis
4. Create technical descriptions for land surveying
5. Generate reports and documentation
