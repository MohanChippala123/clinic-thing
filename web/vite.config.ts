import {defineConfig} from 'vite';
export default defineConfig({server:{port:5174,strictPort:true,proxy:{'/api':{target:process.env.API_PROXY_TARGET || 'http://127.0.0.1:8001',rewrite:p=>p.replace(/^\/api/,'')}}}});
