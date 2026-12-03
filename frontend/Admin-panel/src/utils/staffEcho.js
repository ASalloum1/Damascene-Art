import Pusher from 'pusher-js';
import { configureEcho, echo, echoIsConfigured } from '@laravel/echo-react';
import { createStaffEchoAuthorizer } from '../../../shared/internalMessagingApi.mjs';
import { createStaffEchoLifecycle } from '../../../shared/createStaffEchoLifecycle.mjs';

const staffEcho = createStaffEchoLifecycle({
  Pusher,
  configureEcho,
  echo,
  echoIsConfigured,
  authorizer: createStaffEchoAuthorizer(),
  appKey: import.meta.env.VITE_REVERB_APP_KEY,
});

export const { ensureStaffEcho, disconnectStaffEcho } = staffEcho;
