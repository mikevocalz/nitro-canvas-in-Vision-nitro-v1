cmake_minimum_required(VERSION 3.22.1)
project(NitroCanvasInVision LANGUAGES C CXX)

set(PACKAGE_NAME NitroCanvasInVision)

# Define C++ library and add all sources
add_library(${PACKAGE_NAME} SHARED
        src/main/cpp/cpp-adapter.cpp
        src/main/cpp/JCanvasInViroBridge.cpp
        ../cpp/CanvasInViroCore.cpp
        ../cpp/CanvasInViroCBridge.cpp
)
target_compile_features(${PACKAGE_NAME} PUBLIC cxx_std_20)

# Nitrogen V1 specs: generated sources, include dirs, fbjni / NitroModules /
# ReactAndroid links and Folly definitions, all scoped to this target.
include(${CMAKE_CURRENT_SOURCE_DIR}/../nitrogen/generated/android/NitroCanvasInVision+autolinking.cmake)

# Local includes. cpp/include holds the pure-C facade that Swift also imports.
target_include_directories(${PACKAGE_NAME} PRIVATE
        "src/main/cpp"
        "../cpp"
        "../cpp/include"
)

find_library(LOG_LIB log)
find_library(EGL_LIB    EGL)
find_library(GLES_LIB   GLESv2)

target_link_libraries(
        ${PACKAGE_NAME}
        ${LOG_LIB}
        ${EGL_LIB}                                # EGL for AHardwareBuffer import
        ${GLES_LIB}                               # GLES for GL_TEXTURE_EXTERNAL_OES
        android                                   # AHardwareBuffer (API 26+)
)
