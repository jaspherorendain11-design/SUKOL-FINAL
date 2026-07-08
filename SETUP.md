# SUKOL Setup Guide

## Quick Start (5 minutes)

### 1. Get Supabase Service Role Key

**IMPORTANT:** The backend needs your Supabase **service_role** key (different from the anon key).

**Steps:**
1. Go to: https://supabase.com/dashboard/project/kbhdszunlbirrmbxvjxb/settings/api
2. Scroll to "Project API keys"
3. Copy the **service_role** key (the long secret key, NOT the anon key)
4. Edit `backend/.env` and replace `SUPABASE_SERVICE_KEY` with your key

### 2. Environment Configuration

**Frontend `.env`** (already configured):
```env
VITE_SUPABASE_URL=https://kbhdszunlbirrmbxvjxb.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

**Backend `backend/.env`** (needs service_role key):
```env
SUPABASE_URL=https://kbhdszunlbirrmbxvjxb.supabase.co
SUPABASE_SERVICE_KEY=your_service_role_key_here  # ← UPDATE THIS
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

### 2. Database Setup

The database has been automatically configured with:

- ✅ PostGIS extension enabled
- ✅ All tables created with proper schema
- ✅ Row Level Security policies configured
- ✅ Indexes for performance optimization
- ✅ Generated columns for automatic area calculations

### 3. Install Dependencies

```bash
# Frontend dependencies
npm install

# Backend dependencies
cd backend
npm install
cd ..
```

### 4. Run Development Servers

**Terminal 1 - Backend:**
```bash
cd backend
npm run dev
```

You should see:
```
╔════════════════════════════════════════════════════════╗
║   SUKOL Backend API Server                            ║
║   Status: Running                                     ║
║   Port: 3001                                          ║
╚════════════════════════════════════════════════════════╝
```

**Terminal 2 - Frontend:**
```bash
npm run dev
```

The application will be available at `http://localhost:5173`

### 5. Test the Connection

1. Open http://localhost:5173
2. Click "Register" and create a test account
3. Login with your credentials
4. Create a project - if this works, you're connected to Supabase!

### 5. Build for Production

```bash
npm run build
```

## Database Tables Overview

### Core Tables

1. **users** - User authentication and profiles
2. **projects** - Survey projects with geographic locations
3. **flights** - UAV flight records linked to projects
4. **images** - Uploaded UAV images with GPS metadata

### Survey Tables

5. **boundaries** - Drawn survey boundaries with automatic area calculation
6. **survey_results** - Final survey reports and technical descriptions

### Processing Tables

7. **processing_jobs** - Photogrammetry processing job tracking
8. **orthomosaics** - Generated orthomosaic image references

## Key Features Implemented

### ✅ Authentication System
- User registration with email/password
- Secure login with Supabase Auth
- Protected routes
- Session management

### ✅ Project Management
- Create/Read/Update/Delete projects
- Search and filter functionality
- Project location mapping
- Project details with associated data

### ✅ Flight & Image Management
- Record flight details (date, altitude, overlap)
- Multi-file image upload with progress tracking
- Image metadata storage
- Gallery view

### ✅ Interactive Maps
- Leaflet-based map visualization
- Project markers
- Boundary polygon display
- Auto-centering on locations
- Multiple tile layer support

### ✅ Boundary Drawing
- Click-to-draw polygon tool
- Real-time area calculation
- Multiple units (m², ha, acres)
- Geodesic area calculations using PostGIS
- Clear and restart functionality

### ✅ Survey Results
- Area calculations in multiple units
- Export to JSON and CSV
- Boundary management
- Technical descriptions

### ✅ Processing Jobs
- Job status tracking
- Progress indicators
- Real-time updates
- Ready for external API integration

## Application Structure

```
src/
├── components/          # Reusable UI components
│   ├── Layout.tsx       # Main app layout with navigation
│   ├── ProtectedRoute.tsx
│   ├── CreateProjectModal.tsx
│   ├── CreateFlightModal.tsx
│   ├── UploadImagesModal.tsx
│   └── DrawBoundaryModal.tsx
├── contexts/            # React contexts
│   └── AuthContext.tsx  # Authentication state
├── lib/                 # Utilities and config
│   └── supabase.ts      # Supabase client
├── pages/               # Page components
│   ├── Login.tsx
│   ├── Register.tsx
│   ├── Dashboard.tsx
│   ├── Projects.tsx
│   ├── ProjectDetail.tsx
│   ├── MapView.tsx
│   ├── Surveys.tsx
│   ├── Processing.tsx
│   └── Settings.tsx
├── types/               # TypeScript definitions
│   ├── database.ts      # Database types
│   └── index.ts         # Application types
├── App.tsx              # Main app with routing
└── main.tsx             # Entry point
```

## User Workflow

### Creating Your First Survey

1. **Register/Login**
   - Create an account or login
   - Redirected to dashboard

2. **Create a Project**
   - Click "New Project"
   - Enter name, description
   - Add location coordinates (latitude/longitude)

3. **Record a Flight**
   - Open project details
   - Click "New Flight"
   - Enter flight parameters
   - Upload UAV images

4. **Draw a Boundary**
   - Go to Surveys page
   - Click "Draw Boundary"
   - Select project
   - Click on map to create polygon
   - Area calculated automatically
   - Save boundary

5. **Export Results**
   - View boundary details
   - Export as JSON or CSV
   - Data includes all area calculations

## Geographic Data

### Coordinate System
- **SRID**: 4326 (WGS84)
- **Format**: Decimal degrees (DD)
- **Latitude Range**: -90 to 90
- **Longitude Range**: -180 to 180

### Area Calculation
- Uses PostGIS ST_Area with geography type
- Accurate geodesic calculations
- Results in square meters, hectares, and acres

### Geometry Types
- **Projects**: POINT (location)
- **Boundaries**: POLYGON (survey area)
- **Orthomosaics**: POLYGON (coverage bounds)

## Security Configuration

### Row Level Security (RLS)

All tables have RLS enabled with policies that:
- Users can only access their own data
- Authenticated users required for all operations
- Cascade deletes maintain referential integrity

### Authentication
- Email/password authentication via Supabase
- JWT tokens for session management
- Automatic token refresh
- Secure password hashing

## Storage Configuration

For image uploads, you may need to create a Supabase Storage bucket:

1. Go to Supabase Dashboard → Storage
2. Create a new bucket named `uav-images`
3. Set to public or private based on requirements
4. Configure upload size limits as needed

## Performance Tips

### Database
- Indexes are already created on foreign keys and frequently queried columns
- Use pagination for large datasets
- Consider adding more indexes based on query patterns

### Frontend
- Images are stored references, not embedded
- Map components use lazy loading
- Optimize image sizes before upload

### Caching
- Browser caching for static assets
- Consider implementing service workers for offline support

## Troubleshooting

### Build Warnings
The build may show warnings about chunk sizes. This is normal for a map-heavy application. Consider code splitting for production optimization.

### Map Not Displaying
- Check that Leaflet CSS is loaded in index.html
- Verify network access to tile servers
- Check browser console for errors

### Database Errors
- Verify environment variables are set
- Check Supabase dashboard for table creation
- Ensure RLS policies are active

### Authentication Issues
- Clear browser cache and cookies
- Check Supabase Auth configuration
- Verify email confirmation settings

## Next Steps

### Integration Opportunities
- Connect to WebODM for photogrammetry processing
- Add external API for coordinate transformations
- Implement real-time collaboration features
- Add mobile app support

### Customization
- Modify theme colors in tailwind.config.js
- Add custom map tile providers
- Extend database schema for specific needs
- Create custom export formats

## Support Resources

- **Supabase Documentation**: https://supabase.com/docs
- **Leaflet Documentation**: https://leafletjs.com/reference.html
- **React Router**: https://reactrouter.com/
- **Tailwind CSS**: https://tailwindcss.com/docs

---

**Ready to start surveying!**
