# Image of the built app: nginx serving the static files of `npm run build` (dist/auction-web/browser), the same
# bytes the tests ran against. Build the app first, then, from the repository root:
#   docker build -f docker/Dockerfile -t auction-web .
# The unprivileged nginx image runs as uid 101 and listens on 8080; with a read-only root filesystem it needs
# writable /tmp (an emptyDir in Kubernetes).
FROM nginxinc/nginx-unprivileged:1.30.6-alpine

COPY docker/default.conf /etc/nginx/conf.d/default.conf
COPY docker/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY dist/auction-web/browser /usr/share/nginx/html

EXPOSE 8080
