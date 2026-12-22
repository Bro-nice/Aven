import test from 'node:test';
import assert from 'node:assert/strict';
import { createStructuredLog, redactSensitiveData } from './logger.ts';
import { isBenignDevSocketError } from './apiClient.ts';

test('redactSensitiveData scrubs secrets, bearer tokens, emails, and journals', () => {
  const output = redactSensitiveData({
    authorization: 'Bearer super-secret-token-123',
    passcode: 'hunter2',
    guardianEmail: 'parent@example.com',
    nested: {
      cookie: 'aven_consent=essential_only',
      safeField: 'ok',
    },
    tokenHeader: 'Bearer abc.def.ghi',
  }) as Record<string, unknown>;

  assert.equal(output.authorization, '[REDACTED]');
  assert.equal(output.passcode, '[REDACTED]');
  assert.equal(output.guardianEmail, '[REDACTED]');
  assert.equal(output.tokenHeader, '[REDACTED]');
  assert.deepEqual(output.nested, {
    cookie: '[REDACTED]',
    safeField: 'ok',
  });
});

test('redactSensitiveData strips inline bearer strings', () => {
  assert.equal(redactSensitiveData('Bearer xyz987'), 'Bearer [REDACTED]');
});

test('createStructuredLog produces valid ISO timestamped entry with redacted metadata', () => {
  const entry = createStructuredLog('aven-api', 'error', 'test_event', {
    status: 500,
    apiKey: 'secret-key-value',
  });

  assert.equal(entry.service, 'aven-api');
  assert.equal(entry.level, 'error');
  assert.equal(entry.event, 'test_event');
  assert.ok(!Number.isNaN(Date.parse(entry.ts)));
  assert.equal(entry.meta?.status, 500);
  assert.equal(entry.meta?.apiKey, '[REDACTED]');
});

test('isBenignDevSocketError matches Vite HMR disconnect errors only', () => {
  assert.equal(isBenignDevSocketError(new Error('WebSocket closed without opened.')), true);
  assert.equal(isBenignDevSocketError('Failed to connect to WebSocket'), true);
  assert.equal(isBenignDevSocketError({ message: '[vite] failed to connect to websocket' }), true);
  assert.equal(isBenignDevSocketError(new Error('Cannot read properties of undefined')), false);
  assert.equal(isBenignDevSocketError('Network request failed.'), false);
  assert.equal(isBenignDevSocketError(null), false);
});
