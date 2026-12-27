FROM python:3.11-slim

WORKDIR /app

# Copy requirements first to leverage Docker cache
COPY requirements.txt .

# Install Python dependencies
RUN pip install --no-cache-dir -r requirements.txt

# Copy the rest of the backend code
COPY . .

# Expose default port (overridden at runtime by Railway's $PORT)
EXPOSE 8000

# Dual-stack IPv6 (::) for Railway private networking
CMD ["sh", "-c", "exec uvicorn main:app --host \"::\" --port ${PORT:-8000} --workers 2"]
