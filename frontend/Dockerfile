FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# Build-time env vars (injected via --build-arg in CI)
ARG VITE_GOOGLE_MAPS_API_KEY=""
ARG VITE_STRIPE_PUBLISHABLE_KEY=""
ARG VITE_APP_NAME="NailSalon Platform"
ENV VITE_GOOGLE_MAPS_API_KEY=$VITE_GOOGLE_MAPS_API_KEY
ENV VITE_STRIPE_PUBLISHABLE_KEY=$VITE_STRIPE_PUBLISHABLE_KEY
ENV VITE_APP_NAME=$VITE_APP_NAME
# Sign in with Apple / Google — public client ids; empty = that button stays hidden
ARG VITE_GOOGLE_WEB_CLIENT_ID=""
ARG VITE_GOOGLE_IOS_CLIENT_ID=""
ARG VITE_APPLE_SERVICE_ID=""
ENV VITE_GOOGLE_WEB_CLIENT_ID=$VITE_GOOGLE_WEB_CLIENT_ID
ENV VITE_GOOGLE_IOS_CLIENT_ID=$VITE_GOOGLE_IOS_CLIENT_ID
ENV VITE_APPLE_SERVICE_ID=$VITE_APPLE_SERVICE_ID

RUN npm run build

# Production stage
FROM nginx:1.27-alpine

COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
