-- Create private storage bucket for temporary interview invite screenshots
INSERT INTO storage.buckets (id, name, public)
VALUES ('interview-screenshots', 'interview-screenshots', false)
ON CONFLICT (id) DO NOTHING;

-- Add screenshot storage, verification, and expiry columns to interview_slots
ALTER TABLE interview_slots
  ADD COLUMN IF NOT EXISTS screenshot_path text,
  ADD COLUMN IF NOT EXISTS screenshot_verified boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS screenshot_expires_at timestamptz;

-- Index for efficient daily cleanup of expired screenshots
CREATE INDEX IF NOT EXISTS idx_interview_slots_screenshot_expires
  ON interview_slots (screenshot_expires_at)
  WHERE screenshot_path IS NOT NULL;
