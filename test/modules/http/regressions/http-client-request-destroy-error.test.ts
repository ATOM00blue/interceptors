/**
 * @vitest-environment node
 * @see https://github.com/mswjs/msw/issues/2617
 */
import { it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest'
import http from 'node:http'
import { HttpServer } from '@open-draft/test-server/http'
import { ClientRequestInterceptor } from '../../../../src/interceptors/ClientRequest'
import { sleep } from '../../../helpers'

const httpServer = new HttpServer((app) => {
  app.get('/', async (_req, res) => {
    await sleep(200)
    res.status(200).send('original-response')
  })
})

const interceptor = new ClientRequestInterceptor()

beforeAll(async () => {
  interceptor.apply()
  await httpServer.listen()
})

afterEach(() => {
  interceptor.removeAllListeners()
})

afterAll(async () => {
  interceptor.dispose()
  await httpServer.close()
})

it('emits a single "error" event for a passthrough request destroyed with an error', async () => {
  const errorListener = vi.fn()
  const error = new Error('Custom error')

  await new Promise<void>((resolve) => {
    const request = http.request(httpServer.http.url('/'))
    request.on('error', errorListener)
    request.on('close', () => resolve())
    request.end()

    // Destroy the in-flight request with an error once it's connecting.
    // The passthrough socket must not forward its own (e.g. ECANCELED)
    // error on top of the developer-provided error.
    setImmediate(() => {
      request.destroy(error)
    })
  })

  await sleep(50)

  expect(errorListener).toHaveBeenCalledExactlyOnceWith(error)
})

it('emits a single "error" event for a mocked request destroyed with an error', async () => {
  interceptor.once('request', ({ controller }) => {
    controller.respondWith(new Response('mocked'))
  })

  const errorListener = vi.fn()
  const error = new Error('Custom error')

  await new Promise<void>((resolve) => {
    const request = http.request('http://example.com/resource')
    request.on('error', errorListener)
    request.on('close', () => resolve())
    request.end()
    request.destroy(error)
  })

  await sleep(50)

  expect(errorListener).toHaveBeenCalledExactlyOnceWith(error)
})
