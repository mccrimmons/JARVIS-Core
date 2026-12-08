FROM node:22-alpine AS frontend-build
WORKDIR /build
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM ghcr.io/home-assistant/base:3.24
RUN apk add --no-cache python3 py3-pip
WORKDIR /opt/jarvis
RUN python3 -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH" JARVIS_FRONTEND_DIR="/opt/jarvis/frontend/dist"
COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY --from=frontend-build /build/dist ./frontend/dist
COPY run.sh /run.sh
RUN chmod a+x /run.sh
CMD ["/run.sh"]
