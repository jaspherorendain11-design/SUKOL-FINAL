const { app, BrowserWindow, shell } = require('electron')
const path = require('path')
const isDev = process.env.NODE_ENV === 'development'
const http = require('http')
const httpProxy = require('http-proxy')

// Create proxy server for WebODM
// This replicates Vite's proxy in production
function startProxy() {
  try {
    const proxy = httpProxy.createProxyServer({
      target: 'http://localhost:8000',
      changeOrigin: true,
    })

    proxy.on('error', (err) => {
      console.log('Proxy error (WebODM may not be running):', err.message)
    })

    const server = http.createServer((req, res) => {
      // Strip /webodm-local prefix
      req.url = req.url.replace(/^\/webodm-local/, '') || '/'

      // Add CORS headers
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,PATCH,OPTIONS')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-CSRFToken')
      res.setHeader('Access-Control-Allow-Credentials', 'true')

      if (req.method === 'OPTIONS') {
        res.writeHead(200)
        res.end()
        return
      }

      proxy.web(req, res)
    })

    server.listen(5174, () => {
      console.log('WebODM proxy running on port 5174')
    })

    server.on('error', (err) => {
      console.log('Proxy server error:', err.message)
    })
  } catch (err) {
    console.log('Could not start proxy:', err.message)
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 600,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
    },
    title: 'SUKOL — UAV Survey System',
    show: false,
  })

  if (isDev) {
    win.loadURL('http://localhost:5173')
    win.webContents.openDevTools()
  } else {
    const indexPath = path.join(__dirname, '..', 'dist', 'index.html')
    win.loadFile(indexPath).catch(err => {
      console.error('Load error:', err)
    })
  }

  win.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    console.error('did-fail-load:', errorCode, errorDescription, validatedURL)
  })

  win.webContents.on('dom-ready', () => {
    console.log('DOM ready')
  })

  win.once('ready-to-show', () => {
    win.show()
    win.maximize()
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
}

app.whenReady().then(() => {
  startProxy()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
