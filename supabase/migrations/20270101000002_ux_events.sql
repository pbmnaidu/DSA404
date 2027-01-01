CREATE TABLE IF NOT EXISTS public.ux_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event text NOT NULL CHECK (event IN ('task_started','review_completed','execution_succeeded','execution_failed','resource_opened','sheet_followed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ux_events_event_date_idx ON public.ux_events(event, created_at);
ALTER TABLE public.ux_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users record own UX events" ON public.ux_events;
CREATE POLICY "Users record own UX events" ON public.ux_events FOR INSERT WITH CHECK (auth.uid() = user_id);
