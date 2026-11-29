import asyncio
import os
from unittest import TestCase
from unittest.mock import patch

import httpx

from integration.service import app


class IntegrationServiceTest(TestCase):
    def test_partner_requests_use_server_key_and_filter_parameters(self):
        async def run():
            async def upstream(request):
                self.assertEqual(request.headers['x-api-key'], 'test-key')
                self.assertEqual(request.url.path, '/api/public/events')
                self.assertEqual(request.url.params['category'], 'Sports')
                return httpx.Response(200, json={'items': [{'id': 7, 'title': 'Event'}]})

            async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as upstream_client:
                app.state.http = upstream_client
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as client:
                    with patch.dict(os.environ, {'LOCALLOOP_BASE_URL': 'https://example.test', 'LOCALLOOP_API_KEY': 'test-key'}):
                        result = await client.get('/api/events', params={'category': 'Sports'})
                        self.assertEqual(result.status_code, 200)
                        self.assertEqual(result.json()['items'][0]['id'], 7)
                        self.assertNotIn('test-key', result.text)
        asyncio.run(run())

    def test_unconfigured_partner_and_invalid_coordinates(self):
        async def run():
            async with httpx.AsyncClient() as upstream_client:
                app.state.http = upstream_client
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as client:
                    with patch.dict(os.environ, {'COURTSLOT_BASE_URL': '', 'COURTSLOT_API_KEY': ''}):
                        result = await client.get('/api/places')
                        self.assertEqual(result.status_code, 503)
                        self.assertEqual(result.json()['detail']['code'], 'PARTNER_NOT_CONFIGURED')
                    self.assertEqual((await client.get('/api/places', params={'lat': -6.9})).status_code, 422)
        asyncio.run(run())
