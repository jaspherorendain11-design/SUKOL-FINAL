#!/usr/bin/env node

/**
 * SUKOL Backend - Supabase Connection Test
 *
 * This script verifies that your Supabase credentials are configured correctly.
 * Run: node test-connection.js
 */

import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const { SUPABASE_URL, SUPABASE_SERVICE_KEY, SUPABASE_ANON_KEY } = process.env;

console.log('\n🔍 Testing Supabase Connection...\n');

// Check environment variables
if (!SUPABASE_URL) {
  console.error('❌ SUPABASE_URL is not set in .env');
  process.exit(1);
}

if (!SUPABASE_ANON_KEY) {
  console.error('❌ SUPABASE_ANON_KEY is not set in .env');
  process.exit(1);
}

if (!SUPABASE_SERVICE_KEY || SUPABASE_SERVICE_KEY.includes('placeholder')) {
  console.error('❌ SUPABASE_SERVICE_KEY is not set in .env');
  console.error('\n📝 To fix this:');
  console.error('   1. Go to: https://supabase.com/dashboard/project/kbhdszunlbirrmbxvjxb/settings/api');
  console.error('   2. Copy the service_role key');
  console.error('   3. Update backend/.env with SUPABASE_SERVICE_KEY=your_key\n');
  process.exit(1);
}

console.log('✅ Environment variables found');
console.log(`   URL: ${SUPABASE_URL}`);
console.log(`   Anon Key: ${SUPABASE_ANON_KEY.substring(0, 20)}...`);
console.log(`   Service Key: ${SUPABASE_SERVICE_KEY.substring(0, 20)}...`);

// Test connection
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

try {
  console.log('\n🔌 Testing database connection...');

  const { data, error } = await supabase
    .from('projects')
    .select('count')
    .limit(1);

  if (error) {
    console.error('❌ Database query failed:', error.message);

    if (error.message.includes('JWT')) {
      console.error('\n📝 This looks like an authentication error.');
      console.error('   Your service_role key may be incorrect or expired.');
      console.error('   Please get a fresh key from the Supabase dashboard.\n');
    }

    process.exit(1);
  }

  console.log('✅ Database connection successful!');
  console.log('✅ Can query projects table');

  // Test tables
  console.log('\n📊 Checking database tables...');

  const tables = [
    'users',
    'projects',
    'flights',
    'images',
    'boundaries',
    'survey_results',
    'processing_jobs',
    'orthomosaics'
  ];

  for (const table of tables) {
    const { data, error } = await supabase
      .from(table)
      .select('count')
      .limit(1);

    if (error) {
      console.log(`   ❌ ${table} - ${error.message}`);
    } else {
      console.log(`   ✅ ${table}`);
    }
  }

  console.log('\n🎉 Connection test passed!');
  console.log('\n✨ Your backend is ready to use. Start it with:');
  console.log('   npm run dev\n');

} catch (err) {
  console.error('❌ Unexpected error:', err.message);
  process.exit(1);
}
