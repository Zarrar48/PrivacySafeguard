import socket

import pytest
from pytest_socket import SocketConnectBlockedError


def test_outbound_connections_are_blocked() -> None:
    outbound = socket.socket()
    try:
        with pytest.raises(SocketConnectBlockedError):
            outbound.connect(("93.184.216.34", 80))
    finally:
        outbound.close()


def test_loopback_stays_available() -> None:
    server = socket.socket()
    server.bind(("127.0.0.1", 0))
    server.listen(1)
    client = socket.create_connection(server.getsockname(), timeout=1)
    client.close()
    server.close()
