project(NitroCanvasInVision)
cmake_minimum_required(VERSION 3.9.0)

set (PACKAGE_NAME NitroCanvasInVision)
set (CMAKE_VERBOSE_MAKEFILE ON)
set (CMAKE_CXX_STANDARD 20)

# Define C++ library and add all sources
add_library(${PACKAGE_NAME} SHARED
        src/main/cpp/cpp-adapter.cpp
        src/main/cpp/JCanvasInViroBridge.cpp
        ../cpp/CanvasInViroCore.cpp
        ../cpp/CanvasInViroCBridge.cpp
)

# Add Nitrogen specs :)
include(${CMAKE_SOURCE_DIR}/../nitrogen/generated/android/NitroCanvasInVision+autolinking.cmake)

# Set up local includes
include_directories(
        "src/main/cpp"
        "../cpp"
)

find_library(LOG_LIB log)

find_library(EGL_LIB    EGL)
find_library(GLES_LIB   GLESv2)

# Link all libraries together
target_link_libraries(
        ${PACKAGE_NAME}
        ${LOG_LIB}
        ${EGL_LIB}                                # EGL for AHardwareBuffer import
        ${GLES_LIB}                               # GLES for GL_TEXTURE_EXTERNAL_OES
        android                                   # AHardwareBuffer (API 26+)
)
