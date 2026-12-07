-- Cadence social backend: Realtime authorisation.
-- Only private channels are used:
--   user:<uuid>  receive-only "something changed" nudges for that user (sent by the database).
--   room:<uuid>  Presence ("here now") for members of an active shared study room.
-- No public channels, no student data in payloads, and clients cannot broadcast
-- messages to each other (no chat).

create policy cadence_private_channels_read on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and (
      (select realtime.topic()) = 'user:' || (select auth.uid())::text
      or private.is_room_topic_member((select realtime.topic()))
    )
  );

create policy cadence_room_presence_write on realtime.messages
  for insert to authenticated
  with check (
    realtime.messages.extension = 'presence'
    and private.is_room_topic_member((select realtime.topic()))
  );
