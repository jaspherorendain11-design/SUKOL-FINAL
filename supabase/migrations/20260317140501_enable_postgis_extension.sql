/*
  # Enable PostGIS Extension
  
  1. Extension Setup
    - Enables PostGIS extension for spatial data types and functions
    - Required for storing and querying geographic coordinates and polygons
*/

CREATE EXTENSION IF NOT EXISTS postgis;
