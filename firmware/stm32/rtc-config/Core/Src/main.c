/* USER CODE BEGIN Header */
/**
 ******************************************************************************
 * @file           : main.c
 * @brief          : Main program body
 ******************************************************************************
 * @attention
 *
 * Copyright (c) 2026 STMicroelectronics.
 * All rights reserved.
 *
 * This software is licensed under terms that can be found in the LICENSE file
 * in the root directory of this software component.
 * If no LICENSE file comes with this software, it is provided AS-IS.
 *
 ******************************************************************************
 */
/* USER CODE END Header */
/* Includes ------------------------------------------------------------------*/
#include "main.h"

/* Private includes ----------------------------------------------------------*/
/* USER CODE BEGIN Includes */
#include <stdio.h>
#include <string.h>
/* USER CODE END Includes */

/* Private typedef -----------------------------------------------------------*/
/* USER CODE BEGIN PTD */
typedef struct {
	uint8_t seconds;
	uint8_t minutes;
	uint8_t hours;
	uint8_t date;
	uint8_t month;
	uint8_t day;
	uint16_t year;
} DS1302_Time;
/* USER CODE END PTD */

/* Private define ------------------------------------------------------------*/
/* USER CODE BEGIN PD */

/* USER CODE END PD */

/* Private macro -------------------------------------------------------------*/
/* USER CODE BEGIN PM */

/* USER CODE END PM */

/* Private variables ---------------------------------------------------------*/
UART_HandleTypeDef huart2;

/* USER CODE BEGIN PV */
char uart_buf[64];
uint8_t last_btn_state = GPIO_PIN_SET;

#define DS1302_CLK_PIN  DS1302_CLK_Pin
#define DS1302_CLK_PORT DS1302_CLK_GPIO_Port

#define DS1302_DAT_PIN  DS1302_DAT_Pin
#define DS1302_DAT_PORT DS1302_DAT_GPIO_Port

#define DS1302_RST_PIN  DS1302_RST_Pin
#define DS1302_RST_PORT DS1302_RST_GPIO_Port

DS1302_Time myTime;

// If set time, then set this as 1
#define ENABLE_SET_TIME  0

// Configure time
#define SET_YEAR     2026
#define SET_MONTH    11
#define SET_DATE     30
#define SET_DAY      1 // Mon = 1
#define SET_HOURS    0
#define SET_MINUTES  42
#define SET_SECONDS  0
/* USER CODE END PV */

/* Private function prototypes -----------------------------------------------*/
void SystemClock_Config(void);
static void MX_GPIO_Init(void);
static void MX_USART2_UART_Init(void);
/* USER CODE BEGIN PFP */
void DS1302_Init(void);
void DS1302_SetTime(DS1302_Time *t);
void DS1302_GetTime(DS1302_Time *t);
uint8_t decToBcd(uint8_t val);
uint8_t bcdToDec(uint8_t val);
/* USER CODE END PFP */

/* Private user code ---------------------------------------------------------*/
/* USER CODE BEGIN 0 */
uint8_t decToBcd(uint8_t val) {
	return ((val / 10) << 4) | (val % 10);
}
uint8_t bcdToDec(uint8_t val) {
	return ((val >> 4) * 10) + (val & 0x0F);
}

static void DS1302_DAT_Output(void) {
	GPIO_InitTypeDef GPIO_InitStruct = { 0 };
	GPIO_InitStruct.Pin = DS1302_DAT_PIN;
	GPIO_InitStruct.Mode = GPIO_MODE_OUTPUT_PP;
	GPIO_InitStruct.Pull = GPIO_NOPULL;
	GPIO_InitStruct.Speed = GPIO_SPEED_FREQ_LOW;
	HAL_GPIO_Init(DS1302_DAT_PORT, &GPIO_InitStruct);
}

static void DS1302_DAT_Input(void) {
	GPIO_InitTypeDef GPIO_InitStruct = { 0 };
	GPIO_InitStruct.Pin = DS1302_DAT_PIN;
	GPIO_InitStruct.Mode = GPIO_MODE_INPUT;
	GPIO_InitStruct.Pull = GPIO_PULLUP;
	HAL_GPIO_Init(DS1302_DAT_PORT, &GPIO_InitStruct);
}

void DS1302_WriteByte(uint8_t data) {
	DS1302_DAT_Output();
	for (int i = 0; i < 8; i++) {
		HAL_GPIO_WritePin(DS1302_CLK_PORT, DS1302_CLK_PIN, GPIO_PIN_RESET);
		HAL_GPIO_WritePin(DS1302_DAT_PORT, DS1302_DAT_PIN,
				(data & (1 << i)) ? GPIO_PIN_SET : GPIO_PIN_RESET);
		for (volatile int d = 0; d < 10; d++)
			;
		HAL_GPIO_WritePin(DS1302_CLK_PORT, DS1302_CLK_PIN, GPIO_PIN_SET);
		for (volatile int d = 0; d < 10; d++)
			;
	}
}

uint8_t DS1302_ReadByte(void) {
	uint8_t data = 0;
	DS1302_DAT_Input();
	for (int i = 0; i < 8; i++) {
		HAL_GPIO_WritePin(DS1302_CLK_PORT, DS1302_CLK_PIN, GPIO_PIN_SET);
		for (volatile int d = 0; d < 10; d++)
			;
		HAL_GPIO_WritePin(DS1302_CLK_PORT, DS1302_CLK_PIN, GPIO_PIN_RESET);
		for (volatile int d = 0; d < 10; d++)
			;
		if (HAL_GPIO_ReadPin(DS1302_DAT_PORT, DS1302_DAT_PIN) == GPIO_PIN_SET) {
			data |= (1 << i);
		}
	}
	return data;
}

void DS1302_WriteReg(uint8_t reg, uint8_t val) {
	HAL_GPIO_WritePin(DS1302_RST_PORT, DS1302_RST_PIN, GPIO_PIN_SET);
	DS1302_WriteByte(reg);
	DS1302_WriteByte(val);
	HAL_GPIO_WritePin(DS1302_RST_PORT, DS1302_RST_PIN, GPIO_PIN_RESET);
}

uint8_t DS1302_ReadReg(uint8_t reg) {
	uint8_t val;
	HAL_GPIO_WritePin(DS1302_RST_PORT, DS1302_RST_PIN, GPIO_PIN_SET);
	DS1302_WriteByte(reg);
	val = DS1302_ReadByte();
	HAL_GPIO_WritePin(DS1302_RST_PORT, DS1302_RST_PIN, GPIO_PIN_RESET);
	return val;
}

void DS1302_Init(void) {
	HAL_GPIO_WritePin(DS1302_RST_PORT, DS1302_RST_PIN, GPIO_PIN_RESET);
	HAL_GPIO_WritePin(DS1302_CLK_PORT, DS1302_CLK_PIN, GPIO_PIN_RESET);
	DS1302_WriteReg(0x8E, 0x00); // ปลดล็อก Write Protect
}

void DS1302_SetTime(DS1302_Time *t) {
	DS1302_WriteReg(0x8E, 0x00);
	DS1302_WriteReg(0x80, decToBcd(t->seconds));
	DS1302_WriteReg(0x82, decToBcd(t->minutes));
	DS1302_WriteReg(0x84, decToBcd(t->hours));
	DS1302_WriteReg(0x86, decToBcd(t->date));
	DS1302_WriteReg(0x88, decToBcd(t->month));
	DS1302_WriteReg(0x8A, decToBcd(t->day));
	DS1302_WriteReg(0x8C, decToBcd(t->year % 100));
	DS1302_WriteReg(0x8E, 0x80);
}

void DS1302_GetTime(DS1302_Time *t) {
	t->seconds = bcdToDec(DS1302_ReadReg(0x81) & 0x7F);
	t->minutes = bcdToDec(DS1302_ReadReg(0x83) & 0x7F);
	t->hours = bcdToDec(DS1302_ReadReg(0x85) & 0x3F);
	t->date = bcdToDec(DS1302_ReadReg(0x87) & 0x3F);
	t->month = bcdToDec(DS1302_ReadReg(0x89) & 0x1F);
	t->day = bcdToDec(DS1302_ReadReg(0x8B) & 0x07);
	t->year = 2000 + bcdToDec(DS1302_ReadReg(0x8D));
}
/* USER CODE END 0 */

/**
 * @brief  The application entry point.
 * @retval int
 */
int main(void) {

	/* USER CODE BEGIN 1 */

	/* USER CODE END 1 */

	/* MCU Configuration--------------------------------------------------------*/

	/* Reset of all peripherals, Initializes the Flash interface and the Systick. */
	HAL_Init();

	/* USER CODE BEGIN Init */

	/* USER CODE END Init */

	/* Configure the system clock */
	SystemClock_Config();

	/* USER CODE BEGIN SysInit */

	/* USER CODE END SysInit */

	/* Initialize all configured peripherals */
	MX_GPIO_Init();
	MX_USART2_UART_Init();
	/* USER CODE BEGIN 2 */
	DS1302_Init();
	/* USER CODE END 2 */

	/* Infinite loop */
	/* USER CODE BEGIN WHILE */
	while (1) {
		/* USER CODE END WHILE */

		/* USER CODE BEGIN 3 */
		uint8_t current_btn_state = HAL_GPIO_ReadPin(B1_GPIO_Port, B1_Pin);

		if (current_btn_state == GPIO_PIN_RESET && last_btn_state == GPIO_PIN_SET) {

		#if ENABLE_SET_TIME == 1
		    DS1302_Time setTime = {
		        .year    = SET_YEAR,
		        .month   = SET_MONTH,
		        .date    = SET_DATE,
		        .day     = SET_DAY,
		        .hours   = SET_HOURS,
		        .minutes = SET_MINUTES,
		        .seconds = SET_SECONDS
		    };
		    DS1302_SetTime(&setTime);

		    sprintf(uart_buf, ">>> Time Set: %04d-%02d-%02d %02d:%02d:%02d <<<\r\n",
		            setTime.year, setTime.month, setTime.date,
		            setTime.hours, setTime.minutes, setTime.seconds);
		    HAL_UART_Transmit(&huart2, (uint8_t*)uart_buf, strlen(uart_buf), 100);

		#else
		    DS1302_GetTime(&myTime);

		    sprintf(uart_buf, "Current Time: %04d-%02d-%02d %02d:%02d:%02d\r\n",
		            myTime.year, myTime.month, myTime.date,
		            myTime.hours, myTime.minutes, myTime.seconds);
		    HAL_UART_Transmit(&huart2, (uint8_t*)uart_buf, strlen(uart_buf), 100);
		#endif

		}

		last_btn_state = current_btn_state;
		HAL_Delay(50);
	}
	/* USER CODE END 3 */
}

/**
 * @brief System Clock Configuration
 * @retval None
 */
void SystemClock_Config(void) {
	RCC_OscInitTypeDef RCC_OscInitStruct = { 0 };
	RCC_ClkInitTypeDef RCC_ClkInitStruct = { 0 };

	/** Configure the main internal regulator output voltage
	 */
	__HAL_RCC_PWR_CLK_ENABLE();
	__HAL_PWR_VOLTAGESCALING_CONFIG(PWR_REGULATOR_VOLTAGE_SCALE1);

	/** Initializes the RCC Oscillators according to the specified parameters
	 * in the RCC_OscInitTypeDef structure.
	 */
	RCC_OscInitStruct.OscillatorType = RCC_OSCILLATORTYPE_HSI;
	RCC_OscInitStruct.HSIState = RCC_HSI_ON;
	RCC_OscInitStruct.HSICalibrationValue = RCC_HSICALIBRATION_DEFAULT;
	RCC_OscInitStruct.PLL.PLLState = RCC_PLL_ON;
	RCC_OscInitStruct.PLL.PLLSource = RCC_PLLSOURCE_HSI;
	RCC_OscInitStruct.PLL.PLLM = 16;
	RCC_OscInitStruct.PLL.PLLN = 336;
	RCC_OscInitStruct.PLL.PLLP = RCC_PLLP_DIV4;
	RCC_OscInitStruct.PLL.PLLQ = 4;
	if (HAL_RCC_OscConfig(&RCC_OscInitStruct) != HAL_OK) {
		Error_Handler();
	}

	/** Initializes the CPU, AHB and APB buses clocks
	 */
	RCC_ClkInitStruct.ClockType = RCC_CLOCKTYPE_HCLK | RCC_CLOCKTYPE_SYSCLK
			| RCC_CLOCKTYPE_PCLK1 | RCC_CLOCKTYPE_PCLK2;
	RCC_ClkInitStruct.SYSCLKSource = RCC_SYSCLKSOURCE_PLLCLK;
	RCC_ClkInitStruct.AHBCLKDivider = RCC_SYSCLK_DIV1;
	RCC_ClkInitStruct.APB1CLKDivider = RCC_HCLK_DIV2;
	RCC_ClkInitStruct.APB2CLKDivider = RCC_HCLK_DIV1;

	if (HAL_RCC_ClockConfig(&RCC_ClkInitStruct, FLASH_LATENCY_2) != HAL_OK) {
		Error_Handler();
	}
}

/**
 * @brief USART2 Initialization Function
 * @param None
 * @retval None
 */
static void MX_USART2_UART_Init(void) {

	/* USER CODE BEGIN USART2_Init 0 */

	/* USER CODE END USART2_Init 0 */

	/* USER CODE BEGIN USART2_Init 1 */

	/* USER CODE END USART2_Init 1 */
	huart2.Instance = USART2;
	huart2.Init.BaudRate = 115200;
	huart2.Init.WordLength = UART_WORDLENGTH_8B;
	huart2.Init.StopBits = UART_STOPBITS_1;
	huart2.Init.Parity = UART_PARITY_NONE;
	huart2.Init.Mode = UART_MODE_TX_RX;
	huart2.Init.HwFlowCtl = UART_HWCONTROL_NONE;
	huart2.Init.OverSampling = UART_OVERSAMPLING_16;
	if (HAL_UART_Init(&huart2) != HAL_OK) {
		Error_Handler();
	}
	/* USER CODE BEGIN USART2_Init 2 */

	/* USER CODE END USART2_Init 2 */

}

/**
 * @brief GPIO Initialization Function
 * @param None
 * @retval None
 */
static void MX_GPIO_Init(void) {
	GPIO_InitTypeDef GPIO_InitStruct = { 0 };
	/* USER CODE BEGIN MX_GPIO_Init_1 */

	/* USER CODE END MX_GPIO_Init_1 */

	/* GPIO Ports Clock Enable */
	__HAL_RCC_GPIOC_CLK_ENABLE();
	__HAL_RCC_GPIOH_CLK_ENABLE();
	__HAL_RCC_GPIOA_CLK_ENABLE();
	__HAL_RCC_GPIOB_CLK_ENABLE();

	/*Configure GPIO pin Output Level */
	HAL_GPIO_WritePin(LD2_GPIO_Port, LD2_Pin, GPIO_PIN_RESET);

	/*Configure GPIO pin Output Level */
	HAL_GPIO_WritePin(GPIOB, DS1302_CLK_Pin | DS1302_DAT_Pin | DS1302_RST_Pin,
			GPIO_PIN_RESET);

	/*Configure GPIO pin : B1_Pin */
	GPIO_InitStruct.Pin = B1_Pin;
	GPIO_InitStruct.Mode = GPIO_MODE_IT_FALLING;
	GPIO_InitStruct.Pull = GPIO_NOPULL;
	HAL_GPIO_Init(B1_GPIO_Port, &GPIO_InitStruct);

	/*Configure GPIO pin : LD2_Pin */
	GPIO_InitStruct.Pin = LD2_Pin;
	GPIO_InitStruct.Mode = GPIO_MODE_OUTPUT_PP;
	GPIO_InitStruct.Pull = GPIO_NOPULL;
	GPIO_InitStruct.Speed = GPIO_SPEED_FREQ_LOW;
	HAL_GPIO_Init(LD2_GPIO_Port, &GPIO_InitStruct);

	/*Configure GPIO pins : DS1302_CLK_Pin DS1302_DAT_Pin DS1302_RST_Pin */
	GPIO_InitStruct.Pin = DS1302_CLK_Pin | DS1302_DAT_Pin | DS1302_RST_Pin;
	GPIO_InitStruct.Mode = GPIO_MODE_OUTPUT_PP;
	GPIO_InitStruct.Pull = GPIO_NOPULL;
	GPIO_InitStruct.Speed = GPIO_SPEED_FREQ_LOW;
	HAL_GPIO_Init(GPIOB, &GPIO_InitStruct);

	/* USER CODE BEGIN MX_GPIO_Init_2 */

	/* USER CODE END MX_GPIO_Init_2 */
}

/* USER CODE BEGIN 4 */

/* USER CODE END 4 */

/**
 * @brief  This function is executed in case of error occurrence.
 * @retval None
 */
void Error_Handler(void) {
	/* USER CODE BEGIN Error_Handler_Debug */
	/* User can add his own implementation to report the HAL error return state */
	__disable_irq();
	while (1) {
	}
	/* USER CODE END Error_Handler_Debug */
}
#ifdef USE_FULL_ASSERT
/**
  * @brief  Reports the name of the source file and the source line number
  *         where the assert_param error has occurred.
  * @param  file: pointer to the source file name
  * @param  line: assert_param error line source number
  * @retval None
  */
void assert_failed(uint8_t *file, uint32_t line)
{
  /* USER CODE BEGIN 6 */
  /* User can add his own implementation to report the file name and line number,
     ex: printf("Wrong parameters value: file %s on line %d\r\n", file, line) */
  /* USER CODE END 6 */
}
#endif /* USE_FULL_ASSERT */
