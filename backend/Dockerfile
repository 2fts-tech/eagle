FROM python:3.11-slim

WORKDIR /app

# Copy requirements first to leverage Docker cache
COPY requirements.txt .

# Install Python dependencies
RUN pip install --no-cache-dir -r requirements.txt

# Copy the rest of the backend code
COPY . .

# The API writes no files, so it does not need to be root
USER nobody

# Cloud Run chooses the port and sets PORT. Locally it is 8000
EXPOSE 8000

# One worker, because Cloud Run adds containers when it gets busy
CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
