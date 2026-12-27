-- "Your care plan is ready" notifications sent before T17 pointed to the
-- appointments list. The plan now has its own page.
UPDATE "Notification" SET "onClickPath" = '/my-plan'
WHERE "type" = 'plan-ready' AND "onClickPath" = '/appointments';
