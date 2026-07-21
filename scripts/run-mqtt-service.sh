#!/bin/bash

# 🚀 SomnoAlert MQTT-Supabase Service Setup & Run Script
# ==================================================

set -e

# Colores para output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}╔════════════════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║   🎯 SomnoAlert: MQTT → Supabase Service Setup            ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════════════════════════╝${NC}\n"

# ==================== VERIFICAR DEPENDENCIES ====================

echo -e "${YELLOW}📦 Verificando dependencias...${NC}"

# Verificar Node.js
if ! command -v node &> /dev/null; then
    echo -e "${RED}❌ Node.js no encontrado. Instala Node.js primero.${NC}"
    exit 1
fi
NODE_VERSION=$(node -v)
echo -e "${GREEN}✅ Node.js ${NODE_VERSION}${NC}"

# Verificar npm
if ! command -v npm &> /dev/null; then
    echo -e "${RED}❌ npm no encontrado.${NC}"
    exit 1
fi
echo -e "${GREEN}✅ npm $(npm -v)${NC}\n"

# ==================== VERIFICAR .env ====================

echo -e "${YELLOW}🔐 Verificando configuración...${NC}"

if [ ! -f ".env" ]; then
    echo -e "${YELLOW}⚠️  .env no encontrado. Creando desde .env.example...${NC}"
    cp .env.example .env
    echo -e "${YELLOW}📝 Archivo .env creado. Por favor, actualiza los valores:${NC}"
    echo -e "   - EMQX_HOST, EMQX_PORT, EMQX_USERNAME, EMQX_PASSWORD"
    echo -e "   - SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY"
    echo -e "\n${YELLOW}Edita .env con tus credenciales y vuelve a ejecutar este script.${NC}\n"
    exit 1
fi

# Verificar variables críticas
if ! grep -q "SUPABASE_URL" .env || ! grep -q "SUPABASE_SERVICE_ROLE_KEY" .env; then
    echo -e "${RED}❌ Variables SUPABASE no configuradas en .env${NC}"
    exit 1
fi

if ! grep -q "EMQX_HOST" .env; then
    echo -e "${RED}❌ Variables MQTT no configuradas en .env${NC}"
    exit 1
fi

echo -e "${GREEN}✅ Configuración encontrada${NC}\n"

# ==================== INSTALAR DEPENDENCIAS ====================

echo -e "${YELLOW}📚 Instalando dependencias...${NC}"

# Verificar si package.json existe
if [ ! -f "package.json" ]; then
    echo -e "${RED}❌ package.json no encontrado${NC}"
    exit 1
fi

# Instalar si node_modules no existe
if [ ! -d "node_modules" ]; then
    npm install
    echo -e "${GREEN}✅ Dependencias instaladas${NC}\n"
else
    echo -e "${GREEN}✅ Dependencias ya instaladas${NC}\n"
fi

# ==================== CREAR DIRECTORIO DE LOGS ====================

if [ ! -d "logs" ]; then
    mkdir -p logs
    echo -e "${GREEN}✅ Directorio logs creado${NC}\n"
fi

# ==================== INICIAR SERVICIO ====================

echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━!{NC}"
echo -e "${GREEN}🚀 Iniciando MQTT-Supabase Service...${NC}"
echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}\n"

# Ejecutar servicio
node scripts/mqtt-supabase-service.mjs

# Traceback en caso de error
EXIT_CODE=$?
if [ $EXIT_CODE -ne 0 ]; then
    echo -e "\n${RED}❌ El servicio se cerró con código: $EXIT_CODE${NC}"
    exit $EXIT_CODE
fi
