# 🎯 SUKOL - Start Here

## Current Status: ✅ Ready to Connect

Your SUKOL application is fully built and ready to use! You just need to connect it to Supabase.

```
┌─────────────────────────────────────────────────┐
│  ✅ Frontend (React + TypeScript + Vite)        │
│     - All pages built                          │
│     - Authentication ready                     │
│     - Maps configured                          │
│     - Already has Supabase anon key            │
└─────────────────────────────────────────────────┘
                         │
                         ↓
┌─────────────────────────────────────────────────┐
│  ⚠️  Backend (Express.js)                       │
│     - All API endpoints built                  │
│     - File storage ready                       │
│     - Needs: service_role key ← YOU ARE HERE   │
└─────────────────────────────────────────────────┘
                         │
                         ↓
┌─────────────────────────────────────────────────┐
│  ✅ Database (Supabase PostgreSQL + PostGIS)    │
│     - All tables created                       │
│     - RLS policies active                      │
│     - Spatial features enabled                 │
└─────────────────────────────────────────────────┘
```

## 🔑 One Thing To Do: Get Your Service Role Key

### Step 1: Get the Key (2 minutes)

1. **Open this URL in your browser:**
   ```
   https://supabase.com/dashboard/project/kbhdszunlbirrmbxvjxb/settings/api
   ```

2. **Scroll to "Project API keys"**

3. **Copy the `service_role` key** (it's labeled as "secret" - DO NOT copy the anon key)

   It looks like: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdX...` (very long)

### Step 2: Add it to Backend (1 minute)

1. **Open this file:** `backend/.env`

2. **Find this line:**
   ```env
   SUPABASE_SERVICE_KEY=your_service_role_key_here
   ```

3. **Replace `your_service_role_key_here` with your key:**
   ```env
   SUPABASE_SERVICE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdX...
   ```

4. **Save the file**

### Step 3: Test Connection (1 minute)

```bash
cd backend
npm test
```

You should see:
```
✅ Environment variables found
✅ Database connection successful!
✅ Can query projects table
🎉 Connection test passed!
```

### Step 4: Start Everything (1 minute)

**Terminal 1 - Backend:**
```bash
cd backend
npm run dev
```

**Terminal 2 - Frontend:**
```bash
# From project root
npm run dev
```

## 🎉 You're Done!

Open http://localhost:5173 and:
1. Register a new account
2. Create a project
3. Draw a boundary on the map
4. See the area calculated automatically

## 📚 What You Have

### Frontend Features
- ✅ User authentication (login/register)
- ✅ Project management
- ✅ Flight and image upload
- ✅ Interactive maps with Leaflet
- ✅ Click-to-draw boundary tool
- ✅ Real-time area calculation
- ✅ Survey results export (JSON, CSV)
- ✅ Processing job dashboard

### Backend Features
- ✅ 27 REST API endpoints
- ✅ Local file storage for UAV images
- ✅ Authentication & authorization
- ✅ WebODM/OpenDroneMap integration ready
- ✅ Job queue for processing
- ✅ Automated workflows

### Database
- ✅ 8 tables with relationships
- ✅ PostGIS for spatial operations
- ✅ Automatic area calculations (m², ha, acres)
- ✅ Row Level Security

## 🆘 Troubleshooting

### "Connection test failed"
- Double-check you copied the **service_role** key (not anon)
- Make sure you pasted the complete key (it's very long)
- Verify you edited `backend/.env` (not `.env.example`)

### "Backend won't start"
- Run `cd backend && npm install`
- Make sure port 3001 is not in use

### "Frontend shows errors"
- Run `npm install` from project root
- Clear browser cache
- Check browser console for specific errors

## 📖 Documentation

- **SETUP.md** - Detailed setup instructions
- **COMPLETE_SYSTEM_GUIDE.md** - Full system overview
- **backend/README.md** - Backend API documentation
- **backend/API_GUIDE.md** - API usage examples

## 🎯 Next Steps

Once everything is running:

1. **Create your first survey:**
   - Register → Create Project → Draw Boundary → Export Results

2. **Upload UAV images:**
   - Create Flight → Upload Images → Start Processing

3. **Try WebODM integration** (optional):
   - Install WebODM for real photogrammetry processing

4. **Customize:**
   - Modify colors in `tailwind.config.js`
   - Add your own map tile layers
   - Extend the database schema

---

**Need help?** Check the troubleshooting section in SETUP.md or the backend README.

**Ready to go?** Get your service_role key and start the servers! 🚀
