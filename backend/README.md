# SUKOL Backend API

Express.js backend server for the SUKOL UAV-based land survey application with local file storage and photogrammetry processing integration.

## ⚠️ Quick Start - Get Your Service Role Key

**Before running the backend, you need your Supabase service_role key:**

1. Go to: https://supabase.com/dashboard/project/kbhdszunlbirrmbxvjxb/settings/api
2. Copy the **service_role** key (the secret key, NOT the anon key)
3. Update `backend/.env` with your key:
   ```env
   SUPABASE_SERVICE_KEY=your_service_role_key_here
   ```
4. Then run: `npm install && npm run dev`

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                     Frontend (React)                        │
│                   http://localhost:5173                     │
└────────────────────────┬────────────────────────────────────┘
                         │
                         │ REST API
                         ▼
┌─────────────────────────────────────────────────────────────┐
│                  Backend API (Express)                      │
│                   http://localhost:3001                     │
│                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌─────────────────┐  │
│  │   Routes     │  │ Controllers  │  │   Services      │  │
│  ├──────────────┤  ├──────────────┤  ├─────────────────┤  │
│  │ /projects    │──│ Project CRUD │──│ File Service    │  │
│  │ /flights     │  │ Flight Mgmt  │  │ Processing Svc  │  │
│  │ /images      │  │ Image Upload │  │ Workflow Svc    │  │
│  │ /processing  │  │ Job Tracking │  └─────────────────┘  │
│  │ /boundaries  │  │ Boundary Ops │                        │
│  └──────────────┘  └──────────────┘                        │
│                                                             │
│                  ┌───────────────────┐                     │
│                  │   Middleware      │                     │
│                  ├───────────────────┤                     │
│                  │ Authentication    │                     │
│                  │ Authorization     │                     │
│                  │ File Upload       │                     │
│                  └───────────────────┘                     │
└────────┬──────────────────────────────────────┬────────────┘
         │                                      │
         ▼                                      ▼
┌─────────────────────┐              ┌──────────────────────┐
│  Supabase Database  │              │  Local File Storage  │
│   (PostgreSQL +     │              │                      │
│     PostGIS)        │              │  /uploads/           │
│                     │              │    ├─ projects/      │
│  - Projects         │              │    ├─ orthomosaics/  │
│  - Flights          │              │    └─ temp/          │
│  - Images (refs)    │              │                      │
│  - Boundaries       │              └──────────────────────┘
│  - Processing Jobs  │
└─────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────┐
│            Photogrammetry Engine (Optional)                 │
│              OpenDroneMap / WebODM                          │
│                http://localhost:3000                        │
└─────────────────────────────────────────────────────────────┘
```

## Directory Structure

```
backend/
├── src/
│   ├── config/
│   │   └── database.js          # Supabase client configuration
│   ├── controllers/
│   │   ├── projectController.js # Project CRUD operations
│   │   ├── imageController.js   # Image upload and management
│   │   └── processingController.js # Job management
│   ├── middleware/
│   │   ├── auth.js              # Authentication & authorization
│   │   └── upload.js            # File upload validation
│   ├── routes/
│   │   ├── projects.js          # Project endpoints
│   │   ├── flights.js           # Flight endpoints
│   │   ├── images.js            # Image endpoints
│   │   ├── processing.js        # Processing endpoints
│   │   └── boundaries.js        # Boundary endpoints
│   ├── services/
│   │   ├── fileService.js       # Local file storage operations
│   │   ├── processingService.js # Photogrammetry integration
│   │   └── workflowService.js   # Automated workflows
│   └── server.js                # Express app configuration
├── uploads/
│   ├── projects/                # UAV images organized by project/flight
│   │   └── {projectId}/
│   │       └── {flightId}/
│   │           └── {uuid}.jpg
│   ├── orthomosaics/            # Processed orthomosaics
│   │   └── {projectId}/
│   │       └── {jobId}_orthomosaic.tif
│   └── temp/                    # Temporary upload files
├── package.json
└── .env
```

## Installation

```bash
cd backend
npm install
```

## Configuration

Create a `.env` file in the backend directory:

```env
# Server
PORT=3001
NODE_ENV=development
FRONTEND_URL=http://localhost:5173

# Supabase
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_KEY=your_service_role_key
SUPABASE_ANON_KEY=your_anon_key

# File Upload
UPLOAD_DIR=./uploads
MAX_FILE_SIZE=52428800
ALLOWED_IMAGE_TYPES=image/jpeg,image/jpg,image/png,image/tiff

# Photogrammetry
PHOTOGRAMMETRY_ENGINE=odm
ODM_API_URL=http://localhost:3000
ODM_API_TOKEN=your_odm_token

# Processing
MAX_CONCURRENT_JOBS=2
PROCESSING_TIMEOUT=3600000
```

## Running the Server

```bash
# Development mode with auto-reload
npm run dev

# Production mode
npm start
```

## API Endpoints

### Authentication

All API endpoints (except `/health` and `/`) require authentication via Bearer token in the Authorization header:

```
Authorization: Bearer <supabase_access_token>
```

### Projects

#### GET /api/projects
Get all projects for authenticated user

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "user_id": "uuid",
      "name": "Project Name",
      "location": "POINT(120.9842 14.5995)",
      "description": "Description",
      "created_at": "2024-01-01T00:00:00Z"
    }
  ]
}
```

#### POST /api/projects
Create a new project

**Request Body:**
```json
{
  "name": "My Survey Project",
  "description": "Agricultural land survey",
  "latitude": 14.5995,
  "longitude": 120.9842
}
```

#### GET /api/projects/:id
Get single project by ID

#### PUT /api/projects/:id
Update project

#### DELETE /api/projects/:id
Delete project (cascades to all related data)

### Flights

#### GET /api/flights/project/:projectId
Get all flights for a project

#### POST /api/flights
Create new flight record

**Request Body:**
```json
{
  "project_id": "uuid",
  "flight_date": "2024-01-01T10:00:00Z",
  "altitude": 120,
  "overlap_percentage": 75,
  "notes": "Clear weather conditions"
}
```

#### PUT /api/flights/:id
Update flight record

#### DELETE /api/flights/:id
Delete flight (cascades to images)

### Images

#### POST /api/images/upload
Upload UAV images (multipart/form-data)

**Form Data:**
- `images`: File or File[] - Image files
- `flightId`: string - Flight ID to associate with

**Response:**
```json
{
  "success": true,
  "message": "5 images uploaded successfully",
  "data": [
    {
      "id": "uuid",
      "flight_id": "uuid",
      "filename": "uuid.jpg",
      "file_path": "projects/projectId/flightId/uuid.jpg",
      "latitude": null,
      "longitude": null,
      "altitude": null,
      "captured_at": "2024-01-01T10:00:00Z"
    }
  ]
}
```

#### GET /api/images/flight/:flightId
Get all images for a flight

#### GET /api/images/project/:projectId
Get all images for a project

#### PUT /api/images/:id
Update image metadata (GPS coordinates, altitude)

**Request Body:**
```json
{
  "latitude": 14.5995,
  "longitude": 120.9842,
  "altitude": 120,
  "captured_at": "2024-01-01T10:30:00Z"
}
```

#### DELETE /api/images/:id
Delete image (removes file from disk)

### Processing

#### POST /api/processing/process/:projectId
Start photogrammetry processing for a project

**Request Body:**
```json
{
  "options": {
    "quality": "high",
    "dsm": true,
    "dtm": true
  }
}
```

**Response:**
```json
{
  "success": true,
  "message": "Processing job created and queued",
  "data": {
    "id": "uuid",
    "project_id": "uuid",
    "status": "pending",
    "progress": 0,
    "created_at": "2024-01-01T10:00:00Z"
  }
}
```

#### GET /api/processing/status/:jobId
Get processing job status

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "project_id": "uuid",
    "status": "processing",
    "progress": 45,
    "orthomosaic_path": null,
    "error_message": null,
    "created_at": "2024-01-01T10:00:00Z",
    "started_at": "2024-01-01T10:01:00Z",
    "completed_at": null
  }
}
```

Status values: `pending`, `processing`, `completed`, `failed`

#### GET /api/processing/jobs
Get all processing jobs for authenticated user

#### GET /api/processing/jobs/:projectId
Get all jobs for a specific project

#### POST /api/processing/cancel/:jobId
Cancel a pending or processing job

#### GET /api/processing/queue/status
Get current queue status

**Response:**
```json
{
  "success": true,
  "data": {
    "queuedJobs": 2,
    "activeJobs": 1,
    "maxConcurrent": 2
  }
}
```

#### GET /api/processing/orthomosaic/:projectId
Get latest orthomosaic for a project

### Boundaries

#### GET /api/boundaries/project/:projectId
Get all boundaries for a project

#### POST /api/boundaries
Create new boundary

**Request Body:**
```json
{
  "project_id": "uuid",
  "name": "North Field",
  "geometry": "POLYGON((120.984 14.599,120.985 14.599,120.985 14.600,120.984 14.600,120.984 14.599))"
}
```

**Response includes auto-calculated areas:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "project_id": "uuid",
    "name": "North Field",
    "geometry": "POLYGON(...)",
    "area_sqm": 12345.67,
    "area_hectares": 1.2346,
    "area_acres": 3.0512,
    "created_at": "2024-01-01T10:00:00Z"
  }
}
```

#### PUT /api/boundaries/:id
Update boundary

#### DELETE /api/boundaries/:id
Delete boundary

## File Storage Organization

### UAV Images

Images are stored locally in the following structure:

```
uploads/projects/{projectId}/{flightId}/{uuid}.jpg
```

Example:
```
uploads/projects/abc123/def456/550e8400-e29b-41d4-a716-446655440000.jpg
```

### Orthomosaics

Processed orthomosaics are stored as:

```
uploads/orthomosaics/{projectId}/{jobId}_orthomosaic.tif
```

### Temporary Files

Temporary upload files are automatically cleaned up after 24 hours:

```
uploads/temp/
```

## Photogrammetry Integration

### OpenDroneMap / WebODM

The backend is designed to integrate with OpenDroneMap (ODM) or WebODM for photogrammetry processing.

#### Setup WebODM Locally

```bash
# Install Docker and Docker Compose
# Clone WebODM
git clone https://github.com/OpenDroneMap/WebODM
cd WebODM

# Start WebODM
./webodm.sh start

# WebODM will be available at http://localhost:8000
# API at http://localhost:8000/api
```

#### Configure Backend

Update `.env`:

```env
PHOTOGRAMMETRY_ENGINE=odm
ODM_API_URL=http://localhost:8000
ODM_API_TOKEN=your_api_token
```

Get API token from WebODM dashboard: Profile → API Token

### Processing Workflow

1. **Upload Images**: POST /api/images/upload
2. **Start Processing**: POST /api/processing/process/:projectId
3. **Monitor Status**: GET /api/processing/status/:jobId (poll every 5-10 seconds)
4. **Get Results**: GET /api/processing/orthomosaic/:projectId

### Processing Service

The `ProcessingService` handles:

- Job queue management (max concurrent jobs configurable)
- Communication with ODM API
- Progress tracking
- Result storage
- Error handling

## Automated Workflows

The `WorkflowService` provides end-to-end automation:

### Automated Processing

```javascript
import { WorkflowService } from './services/workflowService.js';

const workflow = await WorkflowService.automatedProcessing(projectId, {
  autoGenerateBoundary: true
});
```

### End-to-End Workflow

Complete workflow from flight creation to processing:

```javascript
const result = await WorkflowService.endToEndWorkflow(
  projectId,
  {
    flight_date: new Date(),
    altitude: 120,
    overlap_percentage: 75
  },
  imageFiles
);
```

### Survey Report Generation

```javascript
const report = await WorkflowService.generateSurveyReport(boundaryId);
```

## Security

### Authentication

- Uses Supabase Auth for token validation
- All endpoints require valid Bearer token
- Tokens validated on every request

### Authorization

- Row Level Security enforced at database level
- Users can only access their own projects
- Admin role can access all data
- Project ownership validated via middleware

### File Upload

- File type validation (JPEG, PNG, TIFF only)
- File size limits (50MB default)
- Temporary file cleanup
- Sanitized filenames (UUIDs)

## Error Handling

All endpoints return consistent error responses:

```json
{
  "error": "Error message",
  "message": "Detailed message (development only)"
}
```

HTTP Status Codes:
- 200: Success
- 201: Created
- 400: Bad Request
- 401: Unauthorized
- 403: Forbidden
- 404: Not Found
- 500: Internal Server Error

## Performance Optimization

### Job Queue

- Configurable max concurrent jobs
- FIFO queue processing
- Prevents server overload
- Automatic retry for failed jobs (future)

### File Operations

- Efficient directory traversal
- Automatic temp file cleanup
- Chunked file uploads
- Stream-based processing for large files

### Database

- Indexed foreign keys
- Spatial indexes on geometry columns
- Connection pooling via Supabase
- Efficient RLS policies

## Monitoring

### Health Check

```bash
curl http://localhost:3001/health
```

Response:
```json
{
  "status": "ok",
  "timestamp": "2024-01-01T10:00:00Z",
  "uptime": 3600
}
```

### Logging

- Request logging via Morgan
- Error logging to console
- Processing job status tracking
- File operation logging

## Development

### Adding New Endpoints

1. Create controller in `src/controllers/`
2. Add route in `src/routes/`
3. Register route in `src/server.js`
4. Add authentication middleware if needed

### Testing

```bash
# Run with nodemon for auto-reload
npm run dev

# Test endpoints with curl
curl -H "Authorization: Bearer $TOKEN" http://localhost:3001/api/projects
```

## Deployment

### Prerequisites

- Node.js 18+
- PostgreSQL with PostGIS (via Supabase)
- Adequate disk space for images
- Optional: WebODM instance

### Environment

- Set NODE_ENV=production
- Use secure JWT secrets
- Configure CORS for production domain
- Set up proper file permissions
- Configure backup for uploads directory

### Process Management

Use PM2 for production:

```bash
npm install -g pm2
pm2 start src/server.js --name sukol-backend
pm2 save
pm2 startup
```

## Future Enhancements

- [ ] WebSocket support for real-time job updates
- [ ] Image EXIF metadata extraction
- [ ] Automatic georeferencing
- [ ] RTK/PPK post-processing integration
- [ ] Cloud storage option (S3, Azure Blob)
- [ ] Job retry mechanism
- [ ] Rate limiting
- [ ] API versioning
- [ ] Swagger documentation
- [ ] Integration tests
- [ ] Docker containerization

## License

MIT

---

**SUKOL Backend - Built for automated UAV survey workflows**
