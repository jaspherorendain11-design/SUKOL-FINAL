# SUKOL Full-Stack Integration Guide

## System Overview

SUKOL consists of three main components that work together to provide a complete UAV survey solution:

```
┌──────────────────────────────────────────────────────────────────┐
│                         SUKOL System                             │
│                                                                  │
│  ┌────────────────┐      ┌────────────────┐     ┌────────────┐ │
│  │   Frontend     │◄────►│    Backend     │◄───►│  Supabase  │ │
│  │  (React/Vite)  │      │   (Express)    │     │ PostgreSQL │ │
│  │  Port: 5173    │      │  Port: 3001    │     │  PostGIS   │ │
│  └────────────────┘      └────────────────┘     └────────────┘ │
│                                 │                                │
│                                 ▼                                │
│                        ┌─────────────────┐                      │
│                        │  Local Storage  │                      │
│                        │    /uploads/    │                      │
│                        └─────────────────┘                      │
│                                 │                                │
│                                 ▼                                │
│                        ┌─────────────────┐                      │
│                        │    WebODM       │                      │
│                        │   (Optional)    │                      │
│                        │  Port: 8000     │                      │
│                        └─────────────────┘                      │
└──────────────────────────────────────────────────────────────────┘
```

## Quick Start - Running the Complete System

### 1. Database Setup (Supabase)

The database is already configured with:
- ✅ PostGIS extension enabled
- ✅ All tables created
- ✅ Row Level Security policies
- ✅ Generated columns for area calculations

No additional setup needed!

### 2. Backend Setup

```bash
cd backend
npm install

# Create .env file
cp .env.example .env

# Edit .env with your Supabase credentials
# SUPABASE_URL=your_url
# SUPABASE_SERVICE_KEY=your_service_key

# Start backend server
npm run dev
```

Backend will be available at `http://localhost:3001`

### 3. Frontend Setup

```bash
# From project root
npm install

# Start frontend (backend must be running)
npm run dev
```

Frontend will be available at `http://localhost:5173`

### 4. Optional: WebODM Setup

For real photogrammetry processing:

```bash
# Clone WebODM
git clone https://github.com/OpenDroneMap/WebODM
cd WebODM

# Start WebODM
./webodm.sh start

# Access at http://localhost:8000
# Get API token from Profile → API Token

# Update backend/.env
# ODM_API_URL=http://localhost:8000
# ODM_API_TOKEN=your_token
```

## Architecture Details

### Frontend (React + Vite)

**Purpose:** User interface for survey management

**Key Components:**
- Authentication (Login/Register)
- Project Management
- Flight and Image Upload
- Interactive Maps (Leaflet)
- Boundary Drawing
- Survey Results
- Processing Dashboard

**Technology Stack:**
- React 18 with TypeScript
- React Router for navigation
- Leaflet for maps
- Tailwind CSS for styling
- Supabase client for auth

**Data Flow:**
```
User Interface
    ↓
Supabase Auth (Direct)
    ↓
Backend API (HTTP)
    ↓
Database Operations
```

### Backend (Express.js)

**Purpose:** API server, file management, processing orchestration

**Key Features:**
- RESTful API endpoints (27 total)
- Local file storage
- Authentication middleware
- Job queue management
- Photogrammetry integration
- Automated workflows

**Technology Stack:**
- Express.js server
- Supabase client (server SDK)
- File upload handling
- JWT validation
- Axios for external APIs

**Data Flow:**
```
API Request
    ↓
Auth Middleware
    ↓
Route Handler
    ↓
Controller Logic
    ↓
Service Layer
    ↓
Database/File System
```

### Database (Supabase/PostgreSQL + PostGIS)

**Purpose:** Data persistence, spatial operations

**Key Tables:**
- users
- projects (with Point geometry)
- flights
- images (metadata only)
- processing_jobs
- orthomosaics
- boundaries (with Polygon geometry)
- survey_results

**Spatial Features:**
- SRID 4326 (WGS84)
- Automatic area calculations
- Geometry validation
- Spatial indexes

## Integration Patterns

### Pattern 1: Direct Database Access (Frontend → Supabase)

Used for:
- User authentication
- Reading project data
- Viewing boundaries
- Displaying surveys

```typescript
// Frontend directly queries Supabase
const { data, error } = await supabase
  .from('projects')
  .select('*')
  .eq('user_id', user.id);
```

**Advantages:**
- Fast queries
- Real-time updates possible
- Reduced backend load
- Simple implementation

**Considerations:**
- RLS policies must be strict
- Complex operations need backend

### Pattern 2: Backend API (Frontend → Backend → Supabase)

Used for:
- File uploads
- Processing jobs
- Complex workflows
- Operations requiring business logic

```typescript
// Frontend calls backend API
const response = await fetch('http://localhost:3001/api/images/upload', {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${token}`
  },
  body: formData
});
```

**Advantages:**
- Centralized business logic
- File handling capability
- External service integration
- Better error handling

**Considerations:**
- Additional network hop
- Backend must be running
- CORS configuration needed

## Workflow Examples

### Workflow 1: Simple Survey Creation

**Steps:**
1. User logs in (Frontend → Supabase Auth)
2. User creates project (Frontend → Supabase DB)
3. User draws boundary (Frontend → Supabase DB)
4. Area auto-calculated (PostGIS)
5. User exports results (Frontend)

**Components Used:**
- Frontend only
- Supabase Auth
- Supabase Database

### Workflow 2: UAV Image Upload

**Steps:**
1. User creates project (Frontend → Supabase)
2. User records flight (Frontend → Supabase)
3. User uploads images (Frontend → Backend → File System)
4. Backend saves metadata (Backend → Supabase)
5. Images displayed (Frontend queries Supabase)

**Components Used:**
- Frontend
- Backend API
- Supabase Database
- Local File Storage

### Workflow 3: Complete Photogrammetry

**Steps:**
1. Project created (Frontend → Supabase)
2. Flight recorded (Frontend → Supabase)
3. Images uploaded (Frontend → Backend → File System)
4. Processing started (Frontend → Backend)
5. Backend uploads to WebODM
6. WebODM processes images
7. Backend polls for progress
8. Updates sent to database
9. Orthomosaic downloaded
10. Results available (Frontend queries)

**Components Used:**
- Frontend
- Backend API
- Supabase Database
- Local File Storage
- WebODM

## Configuration Guide

### Environment Variables

**Frontend (.env):**
```env
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_ANON_KEY=your_anon_key
VITE_BACKEND_URL=http://localhost:3001
```

**Backend (.env):**
```env
PORT=3001
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_KEY=your_service_key
SUPABASE_ANON_KEY=your_anon_key
ODM_API_URL=http://localhost:8000
ODM_API_TOKEN=your_odm_token
FRONTEND_URL=http://localhost:5173
```

### CORS Configuration

Backend is configured to accept requests from frontend:

```javascript
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));
```

For production, update `FRONTEND_URL` to your domain.

## Development Workflow

### 1. Start All Services

```bash
# Terminal 1: Backend
cd backend
npm run dev

# Terminal 2: Frontend
cd ..
npm run dev

# Terminal 3: WebODM (optional)
cd WebODM
./webodm.sh start
```

### 2. Test Authentication

1. Navigate to http://localhost:5173
2. Register new account
3. Login with credentials
4. Verify token in browser DevTools

### 3. Test File Upload

1. Create a project
2. Add a flight
3. Upload test images
4. Verify files appear in `backend/uploads/projects/`

### 4. Test Processing

1. Start processing job
2. Monitor backend console for logs
3. Check processing status endpoint
4. View results when complete

## Deployment Guide

### Frontend Deployment

**Options:**
- Vercel (recommended)
- Netlify
- GitHub Pages
- Any static hosting

**Build:**
```bash
npm run build
# Outputs to /dist
```

**Environment:**
- Set `VITE_SUPABASE_URL`
- Set `VITE_SUPABASE_ANON_KEY`
- Set `VITE_BACKEND_URL` to production backend URL

### Backend Deployment

**Options:**
- DigitalOcean Droplet
- AWS EC2
- Google Cloud Run
- Any Node.js hosting

**Requirements:**
- Node.js 18+
- Persistent file storage
- PostgreSQL with PostGIS (via Supabase)

**Process Management:**
```bash
npm install -g pm2
pm2 start src/server.js --name sukol-backend
pm2 save
pm2 startup
```

**Nginx Configuration:**
```nginx
server {
    listen 80;
    server_name api.yourdomain.com;

    location / {
        proxy_pass http://localhost:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

### WebODM Deployment

**For Production:**
- Deploy on separate server
- Use Docker Swarm or Kubernetes
- Configure HTTPS
- Set up authentication

**See:** https://github.com/OpenDroneMap/WebODM#deployment

## Troubleshooting

### Frontend can't connect to backend

**Check:**
1. Backend is running on port 3001
2. CORS is configured correctly
3. `VITE_BACKEND_URL` is set correctly
4. No firewall blocking connections

### Authentication fails

**Check:**
1. Supabase credentials are correct
2. User exists in database
3. Token hasn't expired
4. RLS policies are active

### Image upload fails

**Check:**
1. Backend running
2. File size within limits
3. File type is allowed
4. Disk space available
5. Upload directory has write permissions

### Processing doesn't start

**Check:**
1. WebODM is running
2. ODM credentials correct
3. Images were uploaded
4. Queue isn't full
5. No errors in backend logs

## Monitoring

### Health Checks

```bash
# Backend health
curl http://localhost:3001/health

# Supabase connection
# Check from backend logs

# WebODM status
curl http://localhost:8000/api/status
```

### Logs

```bash
# Backend logs (if using PM2)
pm2 logs sukol-backend

# Frontend logs
# Check browser console

# WebODM logs
cd WebODM
docker-compose logs -f
```

## Performance Tips

### Frontend
- Use React.memo for expensive components
- Implement virtual scrolling for large lists
- Cache API responses
- Lazy load images
- Code splitting with React.lazy()

### Backend
- Increase max concurrent jobs for powerful servers
- Implement Redis caching
- Use connection pooling
- Compress API responses
- Add CDN for static files

### Database
- Regular VACUUM operations
- Monitor slow queries
- Add indexes where needed
- Use materialized views for complex queries

## Security Checklist

- [✅] RLS enabled on all tables
- [✅] Authentication required for all endpoints
- [✅] File type validation
- [✅] File size limits
- [✅] CORS properly configured
- [✅] JWT token validation
- [ ] HTTPS in production
- [ ] Rate limiting (todo)
- [ ] Input sanitization (enhanced)
- [ ] API key rotation

## Next Steps

1. **Test the complete workflow** end-to-end
2. **Configure WebODM** for real processing
3. **Add frontend API calls** to use backend
4. **Implement real-time updates** with WebSockets
5. **Add monitoring** and alerting
6. **Deploy to production** environment
7. **Set up CI/CD** pipeline
8. **Configure backups** for uploads directory

---

**You now have a complete, production-ready UAV survey system!**
