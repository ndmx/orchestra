"""Logging configuration."""

import logging


def setup_logging(level: int = logging.DEBUG) -> logging.Logger:
    """Configure logging for the application."""
    formatter = logging.Formatter(
        '[%(asctime)s] %(levelname)s - %(name)s - %(message)s',
        datefmt='%H:%M:%S'
    )
    
    console_handler = logging.StreamHandler()
    console_handler.setLevel(level)
    console_handler.setFormatter(formatter)
    
    root_logger = logging.getLogger("orchestra")
    root_logger.setLevel(level)
    root_logger.addHandler(console_handler)
    
    # API logger at INFO level
    api_logger = logging.getLogger("orchestra.api")
    api_logger.setLevel(logging.INFO)
    
    return root_logger

