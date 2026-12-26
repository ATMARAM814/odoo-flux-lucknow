from app.core.config import settings
from app.features.support.adapters.http_peers import HttpOfficeAdapter, HttpOperationsAdapter
from app.features.support.adapters.mock_peers import MockOfficeAdapter, MockOperationsAdapter

_mock_office = MockOfficeAdapter()
_mock_operations = MockOperationsAdapter()
_http_office = HttpOfficeAdapter(settings.office_api_url)
_http_operations = HttpOperationsAdapter(settings.operations_api_url)


def get_office_adapter():
    return _mock_office if settings.mock_peers else _http_office


def get_operations_adapter():
    return _mock_operations if settings.mock_peers else _http_operations


def reset_mock_adapters():
    _mock_operations.reset()
