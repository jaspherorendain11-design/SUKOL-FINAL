# SUKOL API Usage Guide

## Quick Start Examples

### Prerequisites

1. Start the backend server:
```bash
cd backend
npm install
npm run dev
```

2. Get your Supabase access token from the frontend after login, or create one via Supabase Auth API

### Example Workflow

#### 1. Create a Project

```bash
curl -X POST http://localhost:3001/api/projects \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Agricultural Survey - North Field",
    "description": "Annual crop monitoring survey",
    "latitude": 14.5995,
    "longitude": 120.9842
  }'
```

Response:
```json
{
  "success": true,
  "data": {
    "id": "abc123-def456-ghi789",
    "user_id": "user-uuid",
    "name": "Agricultural Survey - North Field",
    "location": "POINT(120.9842 14.5995)",
    "description": "Annual crop monitoring survey",
    "created_at": "2024-01-15T10:00:00Z"
  }
}
```

Save the project `id` for subsequent requests.

#### 2. Create a Flight Record

```bash
curl -X POST http://localhost:3001/api/flights \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "project_id": "abc123-def456-ghi789",
    "flight_date": "2024-01-15T09:00:00Z",
    "altitude": 120,
    "overlap_percentage": 75,
    "notes": "Clear weather, light winds from north"
  }'
```

Response:
```json
{
  "success": true,
  "data": {
    "id": "flight-uuid",
    "project_id": "abc123-def456-ghi789",
    "flight_date": "2024-01-15T09:00:00Z",
    "altitude": 120,
    "overlap_percentage": 75,
    "notes": "Clear weather, light winds from north",
    "created_at": "2024-01-15T10:05:00Z"
  }
}
```

#### 3. Upload UAV Images

```bash
curl -X POST http://localhost:3001/api/images/upload \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -F "flightId=flight-uuid" \
  -F "images=@/path/to/image1.jpg" \
  -F "images=@/path/to/image2.jpg" \
  -F "images=@/path/to/image3.jpg"
```

Response:
```json
{
  "success": true,
  "message": "3 images uploaded successfully",
  "data": [
    {
      "id": "img1-uuid",
      "flight_id": "flight-uuid",
      "filename": "550e8400-e29b-41d4-a716-446655440000.jpg",
      "file_path": "projects/abc123/flight-uuid/550e8400.jpg",
      "created_at": "2024-01-15T10:10:00Z"
    }
  ]
}
```

#### 4. Start Photogrammetry Processing

```bash
curl -X POST http://localhost:3001/api/processing/process/abc123-def456-ghi789 \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "options": {
      "quality": "high",
      "dsm": true,
      "dtm": true
    }
  }'
```

Response:
```json
{
  "success": true,
  "message": "Processing job created and queued",
  "data": {
    "id": "job-uuid",
    "project_id": "abc123-def456-ghi789",
    "status": "pending",
    "progress": 0,
    "created_at": "2024-01-15T10:15:00Z"
  }
}
```

#### 5. Monitor Processing Status

Poll every 5-10 seconds:

```bash
curl -X GET http://localhost:3001/api/processing/status/job-uuid \
  -H "Authorization: Bearer YOUR_TOKEN"
```

Responses during processing:

```json
{
  "success": true,
  "data": {
    "id": "job-uuid",
    "status": "processing",
    "progress": 45,
    "started_at": "2024-01-15T10:16:00Z"
  }
}
```

When completed:

```json
{
  "success": true,
  "data": {
    "id": "job-uuid",
    "status": "completed",
    "progress": 100,
    "orthomosaic_path": "orthomosaics/abc123/job-uuid_orthomosaic.tif",
    "completed_at": "2024-01-15T10:45:00Z"
  }
}
```

#### 6. Create Survey Boundary

```bash
curl -X POST http://localhost:3001/api/boundaries \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "project_id": "abc123-def456-ghi789",
    "name": "North Field Boundary",
    "geometry": "POLYGON((120.9840 14.5990,120.9850 14.5990,120.9850 14.6000,120.9840 14.6000,120.9840 14.5990))"
  }'
```

Response with auto-calculated areas:

```json
{
  "success": true,
  "data": {
    "id": "boundary-uuid",
    "project_id": "abc123-def456-ghi789",
    "name": "North Field Boundary",
    "geometry": "POLYGON(...)",
    "area_sqm": 123456.78,
    "area_hectares": 12.3457,
    "area_acres": 30.5123,
    "created_at": "2024-01-15T11:00:00Z"
  }
}
```

## Common Operations

### Get All Projects

```bash
curl -X GET http://localhost:3001/api/projects \
  -H "Authorization: Bearer YOUR_TOKEN"
```

### Get Project Details with All Related Data

```bash
# Get project
PROJECT_ID="abc123-def456-ghi789"

# Get flights
curl -X GET http://localhost:3001/api/flights/project/$PROJECT_ID \
  -H "Authorization: Bearer YOUR_TOKEN"

# Get images
curl -X GET http://localhost:3001/api/images/project/$PROJECT_ID \
  -H "Authorization: Bearer YOUR_TOKEN"

# Get boundaries
curl -X GET http://localhost:3001/api/boundaries/project/$PROJECT_ID \
  -H "Authorization: Bearer YOUR_TOKEN"

# Get processing jobs
curl -X GET http://localhost:3001/api/processing/jobs/$PROJECT_ID \
  -H "Authorization: Bearer YOUR_TOKEN"
```

### Update Image Metadata (Add GPS Coordinates)

```bash
curl -X PUT http://localhost:3001/api/images/img1-uuid \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "latitude": 14.5995,
    "longitude": 120.9842,
    "altitude": 120,
    "captured_at": "2024-01-15T09:30:00Z"
  }'
```

### Get Queue Status

```bash
curl -X GET http://localhost:3001/api/processing/queue/status \
  -H "Authorization: Bearer YOUR_TOKEN"
```

Response:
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

## Error Responses

### Unauthorized (401)

```json
{
  "error": "No token provided"
}
```

### Forbidden (403)

```json
{
  "error": "Access denied to this project"
}
```

### Not Found (404)

```json
{
  "error": "Project not found"
}
```

### Bad Request (400)

```json
{
  "error": "Invalid file type: image/bmp. Allowed types: image/jpeg, image/jpg, image/png, image/tiff"
}
```

### Server Error (500)

```json
{
  "error": "Failed to create project",
  "message": "Detailed error message (development only)"
}
```

## Integration with WebODM

### Setup

1. Install WebODM:
```bash
git clone https://github.com/OpenDroneMap/WebODM
cd WebODM
./webodm.sh start
```

2. Create API token:
   - Go to http://localhost:8000
   - Login
   - Profile → API Token
   - Copy token

3. Configure backend `.env`:
```env
PHOTOGRAMMETRY_ENGINE=odm
ODM_API_URL=http://localhost:8000
ODM_API_TOKEN=your_token_here
```

### Processing Flow

When you call POST /api/processing/process/:projectId, the backend:

1. Validates project exists and user has access
2. Collects all images from project flights
3. Creates processing job in database
4. Adds job to queue
5. When queue slot available:
   - Uploads images to WebODM
   - Starts processing task
   - Polls WebODM for status every 10 seconds
   - Updates progress in database
   - Downloads orthomosaic when complete
   - Saves to local storage
   - Updates job status to completed

## Automated Workflows

### Example: Complete Survey Workflow

```javascript
// This would be called from a frontend or automation script

const workflow = {
  // Step 1: Create project
  project: await fetch('http://localhost:3001/api/projects', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      name: 'Automated Survey',
      latitude: 14.5995,
      longitude: 120.9842
    })
  }),

  // Step 2: Create flight
  flight: await fetch('http://localhost:3001/api/flights', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      project_id: projectId,
      altitude: 120,
      overlap_percentage: 75
    })
  }),

  // Step 3: Upload images
  images: await uploadImages(flightId, imageFiles),

  // Step 4: Start processing
  job: await fetch(`http://localhost:3001/api/processing/process/${projectId}`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ options: { quality: 'high' } })
  }),

  // Step 5: Poll for completion
  result: await pollUntilComplete(jobId)
};
```

## Best Practices

### File Uploads

1. Validate files on client side before uploading
2. Upload in batches if many files (e.g., 50 at a time)
3. Show progress to user
4. Handle network errors with retry logic

### Processing Jobs

1. Poll status endpoint every 5-10 seconds
2. Don't start new jobs until previous complete (or use queue)
3. Handle timeout scenarios (jobs > 1 hour)
4. Provide user feedback during long operations

### Error Handling

1. Always check `success` field in response
2. Display user-friendly error messages
3. Log full error details for debugging
4. Implement retry logic for network errors

### Performance

1. Use pagination for large lists (future feature)
2. Cache project data on client
3. Lazy load images
4. Compress images before upload when possible

## Security Considerations

### Token Management

- Store tokens securely (httpOnly cookies or secure storage)
- Refresh tokens before expiry
- Never expose tokens in logs or URLs
- Clear tokens on logout

### File Uploads

- Validate file types and sizes on client
- Use virus scanning for production
- Implement rate limiting
- Monitor disk space usage

### API Access

- Use HTTPS in production
- Implement rate limiting
- Log suspicious activity
- Regular security audits

## Troubleshooting

### "No token provided"

Ensure Authorization header is set correctly:
```
Authorization: Bearer your_token_here
```

### "Project not found"

- Verify project ID is correct
- Check user has access to project
- Ensure project exists in database

### Image upload fails

- Check file size (default max 50MB)
- Verify file type (JPEG, PNG, TIFF only)
- Ensure flight ID is valid
- Check disk space on server

### Processing stuck at "pending"

- Check WebODM is running
- Verify ODM_API_URL and ODM_API_TOKEN
- Check processing queue status
- Review server logs for errors

### WebODM integration not working

- Verify WebODM is accessible at configured URL
- Test API token manually
- Check CORS settings
- Review WebODM logs

---

**For more details, see the main [Backend README](./README.md)**
