# Robot Framework + `ICM` Example

Shows how `ICM` plugs into Robot Framework through a single Python library (`IcmRobotLibrary`), keeping `.robot` files readable while avoiding fragile `.resource` file chains across platforms, locales, or flags.

```text
examples/robot/
├── libraries/
│   └── IcmRobotLibrary.py        # Dynamic keyword bridge over the Python ICM kernel
└── tests/
    ├── checkout.robot            # Clean Robot spec (Setup Intent / Target Intent / Verify Oracle)
    └── test_robot_library.py     # Runnable zero-dependency check of the keyword bridge
```

## Run

```sh
# Zero-dependency check of the Python library behind the .robot keywords
python3 -m unittest discover -s examples/robot/tests -v

# With Robot Framework installed
robot --variable PLATFORM:web --variable VIEWPORT:desktop examples/robot/tests/checkout.robot
```
